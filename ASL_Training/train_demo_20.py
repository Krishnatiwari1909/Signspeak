import os
os.environ['TF_USE_LEGACY_KERAS'] = '1'

import json
import numpy as np
import tensorflow as tf
from scipy.interpolate import interp1d
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.utils.class_weight import compute_class_weight
from tensorflow.keras.callbacks import EarlyStopping, ModelCheckpoint, ReduceLROnPlateau
from tensorflow.keras.layers import (
    BatchNormalization,
    Bidirectional,
    Conv1D,
    Dense,
    Dropout,
    GlobalAveragePooling1D,
    GRU,
    InputLayer,
    MaxPooling1D,
    TimeDistributed,
)
from tensorflow.keras.models import Sequential

SEED = 42
np.random.seed(SEED)
tf.random.set_seed(SEED)

WINDOW_SIZE = 30
NUM_LANDMARKS = 135
COORDS = 3

# 20 distinct high-utility demo signs (explicitly includes HELLO, NICE, MEET, I, YOU)
DEMO_WORDS = [
    'HELLO', 'NICE', 'MEET', 'I', 'YOU',
    'THANK_YOU', 'PLEASE', 'YES', 'NO',
    'WANT', 'NEED', 'HELP', 'LOVE', 'GO',
    'WATER', 'FOOD', 'GOOD', 'HAPPY', 'HOME', 'WHAT',
]


def normalize_sequence(seq):
    norm_seq = seq.copy()
    for t in range(seq.shape[0]):
        l_sh = seq[t, 11]
        r_sh = seq[t, 12]
        dist = np.linalg.norm(r_sh - l_sh)
        if dist > 0.05:
            norm_seq[t] = seq[t] / (dist / 0.4)
    return norm_seq


def augment_temporal_speed(seq, speed_factor):
    T = seq.shape[0]
    orig_times = np.linspace(0, 1, T)
    new_len = max(10, min(int(round(T / speed_factor)), 50))
    f = interp1d(orig_times, seq, axis=0, kind='linear', fill_value='extrapolate')
    sampled = f(np.linspace(0, 1, new_len))

    if new_len < T:
        pad_front = (T - new_len) // 2
        pad_back = T - new_len - pad_front
        out = np.zeros_like(seq)
        out[pad_front:pad_front + new_len] = sampled
        if pad_front > 0:
            out[:pad_front] = sampled[0]
        if pad_back > 0:
            out[-pad_back:] = sampled[-1]
        return out
    idx = np.linspace(0, new_len - 1, T).astype(int)
    return sampled[idx]


def augment_webcam_domain(seq, drop_inactive_hand=False):
    """
    Simulates real laptop webcam differences:
    - Different pose.z camera depth offset (originZ shift across all landmarks)
    - Slight scale and framing shifts
    - Optional desk-crop dropout of non-signing resting hand
    """
    out = seq.copy()
    scale = np.random.uniform(0.90, 1.12)
    xy_shift = np.random.uniform(-0.03, 0.03, size=(1, 1, 2)).astype(np.float32)
    z_shift = np.random.uniform(-0.45, 0.45)

    out[:, :, :2] = out[:, :, :2] * scale + xy_shift
    out[:, :, 2] = out[:, :, 2] * scale + z_shift
    out[:, 33:75, :] += np.random.normal(0, 0.003, size=(WINDOW_SIZE, 42, 3)).astype(np.float32)

    if drop_inactive_hand:
        lh_energy = np.abs(seq[:, 33:54, :]).sum()
        rh_energy = np.abs(seq[:, 54:75, :]).sum()
        # Zero out the quieter resting hand when one hand dominates (matches desk-cropped webcams)
        if rh_energy > lh_energy * 2.5:
            out[:, 33:54, :] = 0.0
        elif lh_energy > rh_energy * 2.5:
            out[:, 54:75, :] = 0.0

    return out


def augment_temporal_shift(seq, max_shift=3):
    shift = np.random.randint(-max_shift, max_shift + 1)
    if shift == 0:
        return augment_webcam_domain(seq, drop_inactive_hand=True)
    out = np.empty_like(seq)
    if shift > 0:
        out[:shift] = seq[0]
        out[shift:] = seq[:-shift]
    else:
        k = -shift
        out[:-k] = seq[k:]
        out[-k:] = seq[-1]
    return augment_webcam_domain(out, drop_inactive_hand=False)


def make_idle_samples(count):
    """Generates resting/lowered-hand _idle sequences without overlapping active signing space."""
    idle = []
    for s in range(count):
        seq = np.zeros((WINDOW_SIZE, NUM_LANDMARKS, COORDS), dtype=np.float32)
        dx = np.random.uniform(-0.03, 0.03)
        dy = np.random.uniform(-0.03, 0.03)
        dz = np.random.uniform(-0.35, 0.35)

        base_pose = np.zeros((33, 3), dtype=np.float32)
        base_pose[11] = [0.2 + dx, dy, 0.0]
        base_pose[12] = [-0.2 + dx, dy, 0.0]
        base_pose[0] = [dx, -0.25 + dy, 0.0]

        has_low_hands = (s % 2 == 0)
        base_lhand = np.zeros((21, 3), dtype=np.float32)
        base_rhand = np.zeros((21, 3), dtype=np.float32)
        if has_low_hands:
            base_lhand[:, :] = [0.25 + dx, 0.55 + dy, dz]
            base_rhand[:, :] = [-0.25 + dx, 0.55 + dy, dz]

        for t in range(WINDOW_SIZE):
            b = np.sin(2 * np.pi * t / 30.0) * 0.005
            seq[t, :33, :] = base_pose + np.random.normal(0, 0.002, (33, 3)) + [0, b, 0]
            if has_low_hands:
                seq[t, 33:54, :] = base_lhand + np.random.normal(0, 0.002, (21, 3))
                seq[t, 54:75, :] = base_rhand + np.random.normal(0, 0.002, (21, 3))
            seq[t, 75:, :] = [dx, -0.25 + dy + b, dz * 0.5] + np.random.normal(0, 0.002, (60, 3))
        idle.append(seq)
    return np.array(idle, dtype=np.float32)


def build_model(num_classes):
    model = Sequential([
        InputLayer(batch_input_shape=(None, WINDOW_SIZE, NUM_LANDMARKS, COORDS)),
        TimeDistributed(Conv1D(64, kernel_size=3, padding='same', activation='relu')),
        TimeDistributed(BatchNormalization()),
        TimeDistributed(MaxPooling1D(pool_size=2)),
        TimeDistributed(Dropout(0.15)),

        TimeDistributed(Conv1D(128, kernel_size=3, padding='same', activation='relu')),
        TimeDistributed(BatchNormalization()),
        TimeDistributed(GlobalAveragePooling1D()),
        TimeDistributed(Dropout(0.15)),

        Bidirectional(GRU(64, return_sequences=True, reset_after=False)),
        Dropout(0.25),
        Bidirectional(GRU(64, return_sequences=False, reset_after=False)),
        Dropout(0.25),

        Dense(128, activation='relu'),
        BatchNormalization(),
        Dropout(0.25),
        Dense(num_classes, activation='softmax'),
    ])
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=1e-3),
        loss='sparse_categorical_crossentropy',
        metrics=['accuracy'],
    )
    return model


def main():
    x_arch = os.path.join('archive_2000_words_model', 'X_2000.npy')
    y_arch = os.path.join('archive_2000_words_model', 'y_2000.npy')

    print('Loading raw clips from archive_2000_words_model...')
    y_all = np.load(y_arch)
    mask = np.isin(y_all, DEMO_WORDS)
    y_sel = np.array(y_all[mask])
    X_all = np.load(x_arch, mmap_mode='r')
    X_sel = np.array([normalize_sequence(seq) for seq in np.array(X_all[mask], dtype=np.float32)], dtype=np.float32)

    print(f'Selected {len(X_sel)} raw clips across {len(set(y_sel))} demo signs.')

    X_tr_raw, X_va_raw, y_tr_raw, y_va_raw = train_test_split(
        X_sel, y_sel, test_size=0.2, random_state=SEED, stratify=y_sel
    )

    # Augment ONLY training clips (includes z-depth variance + laptop resting-hand dropout)
    X_train_list, y_train_list = [], []
    for seq, lbl in zip(X_tr_raw, y_tr_raw):
        X_train_list.extend([
            seq,
            augment_webcam_domain(seq, drop_inactive_hand=True),
            augment_webcam_domain(augment_temporal_speed(seq, 1.25), drop_inactive_hand=False),
            augment_webcam_domain(augment_temporal_speed(seq, 0.78), drop_inactive_hand=True),
            augment_webcam_domain(seq, drop_inactive_hand=False),
            augment_temporal_shift(seq, max_shift=3),
            augment_temporal_shift(augment_temporal_speed(seq, 1.12), max_shift=2),
        ])
        y_train_list.extend([lbl] * 7)

    idle_tr = make_idle_samples(120)
    idle_va = make_idle_samples(24)

    X_train = np.vstack([np.array(X_train_list, dtype=np.float32), idle_tr])
    y_train_str = np.concatenate([np.array(y_train_list), np.array(['_idle'] * len(idle_tr))])

    X_val = np.vstack([X_va_raw, idle_va])
    y_val_str = np.concatenate([y_va_raw, np.array(['_idle'] * len(idle_va))])

    encoder = LabelEncoder()
    y_train = encoder.fit_transform(y_train_str)
    y_val = encoder.transform(y_val_str)
    classes = list(encoder.classes_)
    num_classes = len(classes)

    weights = compute_class_weight('balanced', classes=np.unique(y_train), y=y_train)
    weights_dict = dict(enumerate(weights))

    print(f'Train samples (augmented): {len(X_train)} | Unseen real Val samples: {len(X_val)} | Classes: {num_classes}')

    model = build_model(num_classes)
    ckpt_path = 'demo_20_checkpoint.h5'
    callbacks = [
        EarlyStopping(
            monitor='val_accuracy',
            patience=20,
            start_from_epoch=15,
            restore_best_weights=True,
            verbose=1,
        ),
        ReduceLROnPlateau(monitor='val_loss', factor=0.5, patience=6, min_lr=1e-5, verbose=1),
        ModelCheckpoint(ckpt_path, monitor='val_accuracy', save_best_only=True, verbose=0),
    ]

    model.fit(
        X_train, y_train,
        validation_data=(X_val, y_val),
        epochs=60,
        batch_size=32,
        class_weight=weights_dict,
        callbacks=callbacks,
        verbose=2,
    )

    preds = np.argmax(model.predict(X_val, verbose=0), axis=1)
    real_mask = y_val_str != '_idle'
    overall_real_acc = np.mean(preds[real_mask] == y_val[real_mask])
    full_acc = np.mean(preds == y_val)
    print('\n=== UNSEEN CLIP VALIDATION RESULTS ===')
    print(f'Unseen Real Signs Accuracy: {overall_real_acc * 100:.2f}% ({np.sum(preds[real_mask] == y_val[real_mask])}/{np.sum(real_mask)})')
    print(f'Overall Val Accuracy (with _idle): {full_acc * 100:.2f}%')
    for word in ['HELLO', 'NICE', 'MEET', 'I', 'YOU', 'THANK_YOU', 'PLEASE', 'WANT', 'HELP', 'GOOD', 'YES', 'NO']:
        w_idx = y_val_str == word
        if np.any(w_idx):
            w_acc = np.mean(preds[w_idx] == y_val[w_idx])
            pred_words = [classes[p] for p in preds[w_idx]]
            print(f'  {word:10s}: {w_acc * 100:5.1f}% (n={np.sum(w_idx)}) -> preds={pred_words}')

    # Verify robustness to webcam z-shift and dropped resting hand on HELLO / I / YOU
    print('\n=== WEBCAM Z-SHIFT & CROP ROBUSTNESS CHECK ===')
    for w in ['HELLO', 'NICE', 'MEET', 'I', 'YOU']:
        clip = X_sel[y_sel == w][0].copy()
        clip_z = clip.copy(); clip_z[:, :, 2] -= 0.35
        clip_crop = clip.copy(); clip_crop[:, 33:54, :] = 0.0
        pz = model.predict(clip_z[None], verbose=0)[0]
        pc = model.predict(clip_crop[None], verbose=0)[0]
        print(f'  {w:5s} z_shift -> {classes[int(np.argmax(pz))]} ({np.max(pz):.2f}) | crop_lh -> {classes[int(np.argmax(pc))]} ({np.max(pc):.2f})')

    out_dir = os.path.abspath(os.path.join('..', 'sign-language-translator', 'public', 'models', 'demo'))
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, 'labels.json'), 'w') as f:
        json.dump(classes, f)

    import tf2onnx
    spec = (tf.TensorSpec((1, WINDOW_SIZE, NUM_LANDMARKS, COORDS), tf.float32, name='input'),)
    model_proto, _ = tf2onnx.convert.from_keras(model, input_signature=spec, opset=13)
    onnx_path = os.path.join(out_dir, 'model.onnx')
    with open(onnx_path, 'wb') as f:
        f.write(model_proto.SerializeToString())

    import onnxruntime as ort
    sess = ort.InferenceSession(onnx_path)
    in_name = sess.get_inputs()[0].name
    out_name = sess.get_outputs()[0].name
    sample = X_val[:1]
    max_diff = float(np.max(np.abs(model.predict(sample, verbose=0) - sess.run([out_name], {in_name: sample})[0])))
    print(f'\nExported ONNX to {onnx_path} ({os.path.getsize(onnx_path) / 1024:.1f} KB), max parity diff={max_diff:.2e}')


if __name__ == '__main__':
    main()
