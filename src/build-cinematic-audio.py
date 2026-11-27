"""Render the conversational cues and the original opening score locally."""
import argparse
import json
from pathlib import Path
import wave

import numpy as np
import onnxruntime as ort


SOURCE = Path(__file__).resolve().parent
MEDIA = SOURCE.parent / 'media'
VOICE_RATE = 24000
SCORE_RATE = 48000
PHRASES = {
    'greeting': ('kˈɪdəlɚ.', 0.97),
    'awake': ('aɪm hˈɪɹ.', 0.98),
    'enter': ('ˈoʊpənɪŋ ðə kˈoʊdɛks wˈɜɹkspeɪs. ɪts ɔl jˈɔɹz, kˈɪdəlɚ.', 1.02),
}


def write_wav(path, samples, rate):
    with wave.open(str(path), 'wb') as output:
        channels = 1 if samples.ndim == 1 else samples.shape[1]
        output.setparams((channels, 2, rate, 0, 'NONE', 'not compressed'))
        output.writeframes(np.round(np.clip(samples, -.999, .999)*32767).astype('<i2').tobytes())


def finish_voice(samples):
    samples = samples - np.mean(samples)
    peak = np.max(np.abs(samples))
    if peak < .01:
        raise ValueError('The speech model returned a silent cue.')
    loud = np.flatnonzero(np.abs(samples) > peak*.013)
    sound = samples[max(0, loud[0]-840):loud[-1]+1].copy()
    attack = min(180, len(sound))
    release = min(380, len(sound))
    sound[:attack] *= np.linspace(0, 1, attack)
    sound[-release:] *= np.linspace(1, 0, release)
    voiced = sound[np.abs(sound) > peak*.044]
    rms = np.sqrt(np.mean(voiced**2))
    sound *= min(.69/peak, .186/rms)
    return np.pad(sound, (0, 2280))


def speech_levels(samples):
    count = (len(samples)*60 + VOICE_RATE-1)//VOICE_RATE
    blocks = np.pad(samples, (0, count*400-len(samples))).reshape((-1, 400))
    envelope = np.minimum(1, np.sqrt(np.mean(blocks**2, axis=1))*6.1)
    return {'seconds': len(samples)/VOICE_RATE, 'envelope': [round(float(v), 3) for v in envelope]}


def render_voice(model_dir, voice, output, timing):
    vocab = json.loads((model_dir/'config.json').read_text(encoding='utf-8'))['vocab']
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    model = ort.InferenceSession(str(model_dir/'kokoro-v1.0.int8.onnx'), opts, providers=['CPUExecutionProvider'])
    token_input = next(item.name for item in model.get_inputs() if item.name in ('tokens', 'input_ids'))
    with np.load(model_dir/'voices-v1.0.bin') as voices:
        style = voices[voice]
    for key, (phones, speed) in PHRASES.items():
        tokens = [vocab[phone] for phone in phones]
        samples = model.run(None, {
            token_input: np.array([[0, *tokens, 0]], dtype=np.int64),
            'style': style[len(tokens)-1],
            'speed': np.array([speed], dtype=np.float32),
        })[0].ravel()
        samples = finish_voice(samples)
        timing[key] = speech_levels(samples)
        write_wav(output/f'{key}.wav', samples, VOICE_RATE)
        print(f'{key}: {timing[key]["seconds"]:.3f} s')


def ease(start, stop, time):
    progress = np.clip((time-start)/(stop-start), 0, 1)
    return progress*progress*(3-2*progress)


def organ_note(time, midi, start, stop, gain, pan, air):
    t = time-start
    f = 440*2**((midi-69)/12)
    profile = ease(start, start+1.12, time)*(1-ease(stop, stop+1.69, time))
    phase = 2*np.pi*f*t
    pipes = (
        np.sin(phase+.17*np.sin(2*np.pi*.19*t))
        + .29*np.sin(phase*2.001+.55)
        + .105*np.sin(phase*3.003+.12)
        + .057*np.sin(phase*4.01+1.15)
    )
    if air:
        pipes += .22*np.sin(phase*.996+.63)+.08*np.sin(phase*2.006-1.04)
    note = gain*profile*pipes*(.94+.06*np.sin(2*np.pi*.27*t+pan))
    levels = np.sqrt(np.array([(1-pan)/2, (1+pan)/2]))
    return note[:, None]*levels


def render_score(output, timing):
    boot = json.loads((SOURCE/'timeline.json').read_text(encoding='utf-8'))
    finish = boot['awake'] + timing['awake']['seconds'] + 1.84
    time = np.arange(round(finish*SCORE_RATE))/SCORE_RATE
    score = np.zeros((len(time), 2))
    # A held pedal, overlapping stops, and a slow upper suspension.
    for midi, start, stop, gain, pan in [
        (38, 3.06, 8.74, .53, -.06), (45, 3.29, 8.55, .32, .11),
        (53, 3.79, 6.01, .21, -.38), (60, 4.05, 6.21, .18, .31),
        (64, 4.68, 6.96, .22, -.22), (62, 5.55, 8.60, .26, .34),
        (55, 5.82, 8.78, .20, -.36), (57, 6.46, 8.76, .24, .27),
        (65, 6.64, 8.84, .13, -.23), (69, 7.13, 8.68, .11, .39),
    ]:
        score += organ_note(time, midi, start, stop, gain, pan, midi >= 53)
    wet = score.copy()
    for seconds, attenuation in [(.079,.115), (.149,.095), (.231,.080), (.347,.070), (.496,.043)]:
        delay = round(seconds*SCORE_RATE)
        wet[delay:] += score[:-delay, ::-1]*attenuation
    wet *= .081/np.max(np.abs(wet))
    for cue in ('greeting', 'awake'):
        start = boot[cue]
        release = start+timing[cue]['seconds']
        duck = ease(start-.15, start+.015, time)*(1-ease(release-.09, release+.45, time))
        wet *= (1-.62*duck[:, None])
    wet *= (1-ease(finish-.72, finish, time))[:, None]
    write_wav(output/'crossing-score.wav', wet, SCORE_RATE)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model_dir', type=Path)
    parser.add_argument('--voice', default='am_michael')
    args = parser.parse_args()
    timing_file = SOURCE/'voice-data.json'
    timing = json.loads(timing_file.read_text(encoding='utf-8'))
    timing.pop('sir', None)
    render_voice(args.model_dir, args.voice, MEDIA, timing)
    render_score(MEDIA, timing)
    timing_file.write_text(json.dumps(timing, separators=(',', ':')), encoding='utf-8')
