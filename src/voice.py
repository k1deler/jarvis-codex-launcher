import array
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

from piper import PiperVoice, SynthesisConfig

HERE = Path(__file__).resolve().parent
MODEL, FFMPEG = map(str, sys.argv[1:3])
MEDIA = HERE.parent / 'media'
voice = PiperVoice.load(MODEL)
lines = json.loads((HERE / 'lines.json').read_text(encoding='utf-8'))
timing_path = HERE / 'voice-data.json'
timing = json.loads(timing_path.read_text(encoding='utf-8')) if timing_path.exists() else {}

for key, subtitles in lines.items():
    if key in ('greeting', 'awake', 'enter'):
        continue
    english = subtitles[1]
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / 'voice.wav'
        with wave.open(str(raw), 'wb') as wav:
            voice.synthesize_wav(english.replace('’', "'"), wav, syn_config=SynthesisConfig(length_scale=0.98, noise_scale=0.54))
        target = MEDIA / f'{key}.wav'
        subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-i', str(raw), '-af', 'asetrate=20400,aresample=22050,atempo=1.09,highpass=f=70,equalizer=f=180:t=o:w=1.4:g=2.1,acompressor=threshold=0.12:ratio=2.3:attack=6:release=60,afade=t=in:d=0.012', str(target)], check=True)
    with wave.open(str(target), 'rb') as wav:
        rate = wav.getframerate()
        samples = array.array('h', wav.readframes(wav.getnframes()))
    peak = max(abs(value) for value in samples)
    right = max(i for i, sample in enumerate(samples) if abs(sample) > peak * .013)
    left = next(i for i, sample in enumerate(samples) if abs(sample) > peak * .011)
    samples = samples[max(0,left-int(rate*.035)):min(len(samples),right+int(rate*.085))]
    tail = min(len(samples),int(rate*.022))
    for i in range(1,tail+1):
        samples[-i] = int(samples[-i]*i/tail)
    with wave.open(str(target), 'wb') as wav:
        wav.setparams((1,2,rate,0,'NONE','not compressed'))
        wav.writeframes(samples.tobytes())
    envelope = []
    for frame in range(math.ceil(len(samples)*60/rate)):
        part=samples[int(frame*rate/60):int((frame+1)*rate/60)]
        rms = math.sqrt(sum(value*value for value in part)/max(1,len(part)))/32768
        envelope.append(round(min(1,rms*5.7), 3))
    timing[key] = {'seconds': len(samples)/rate, 'envelope': envelope}
    print(key, round(len(samples)/rate,3), flush=True)

timing_path.write_text(json.dumps(timing,separators=(',',':')), encoding='utf-8')
