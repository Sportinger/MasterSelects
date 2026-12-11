# Makes the two synthetic test sounds of the docs (no recorded material) beside this file:
# test_music_chords.mp3 (a chord loop) and test_voice_phrases.mp3 (a buzzy "voice" in phrases).
#   python3 -I make-test-sound.py    (needs ffmpeg with libmp3lame; see README.md)
import os, subprocess, tempfile
import math, struct, wave, random
SR = 44100
os.chdir(tempfile.mkdtemp(prefix='ms-test-sound-'))
def write(name, samples):
    with wave.open(name, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(s * 32767)))) for s in samples))
def fade(t, d, a=0.05, r=0.4): return min(1, t / a, (d - t) / r)
# Music: C, Am, F, G (2.5 s each), bass an octave down, a pluck on every half second, louder on the bar.
CH = [(261.63, 329.63, 392.0), (220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (196.0, 246.94, 293.66)]
music = []
for i in range(SR * 10):
    t = i / SR; r, a, b = CH[min(3, int(t / 2.5))]
    beat = t % 0.5; e = 0.25 + 0.75 * math.exp(-4 * beat) * (1 if int(t / 0.5) % 4 == 0 else 0.7)
    tone = lambda f: math.sin(2 * math.pi * f * t) + 0.3 * math.sin(4 * math.pi * f * t)
    music.append(fade(t, 10) * e * 0.8 * (0.32 * math.sin(math.pi * r * t) + 0.22 * tone(r) + 0.18 * tone(a) + 0.18 * tone(b)))
write('music.wav', music)
# Voice: 1.8 s phrases with 0.7 s pauses, syllables at 4.6 per second, loud and quiet phrases in turn.
voice = []
for i in range(SR * 10):
    t = i / SR; p = t % 2.5
    if p >= 1.8: voice.append(0.0); continue
    level = 1.0 if int(t / 2.5) % 2 == 0 else 0.3
    syl = math.sin(math.pi * ((t * 4.6) % 1)) ** 2 * (0.6 + 0.4 * math.sin(2 * math.pi * 1.3 * t))
    ph = 2 * math.pi * (118 * t - 12 / (2 * math.pi * 0.7) * math.cos(2 * math.pi * 0.7 * t))
    g = sum(amp * math.sin(k * ph) for k, amp in ((1, 1), (2, .6), (3, .45), (4, .3), (5, .2), (6, .15), (8, .1)))
    voice.append(fade(t, 10, r=0.3) * level * syl * g * 0.3)
write('voice.wav', voice)

here = os.path.dirname(os.path.abspath(__file__))
ffmpeg = lambda wav, chain, rate, out: subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', chain,
    '-c:a', 'libmp3lame', '-b:a', rate, os.path.join(here, out)], check=True)
ffmpeg('music.wav', 'aecho=0.6:0.5:60:0.25,volume=12dB,alimiter=limit=0.7:level=false', '96k', 'test_music_chords.mp3')
ffmpeg('voice.wav', 'equalizer=f=600:t=q:w=1.5:g=8,equalizer=f=1700:t=q:w=2:g=6,highpass=f=90,lowpass=f=5000,'
    'alimiter=limit=0.7:level=false', '64k', 'test_voice_phrases.mp3')
os.remove('music.wav'); os.remove('voice.wav')
