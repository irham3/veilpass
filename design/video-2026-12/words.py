"""Word times for every cut line, from local whisper. python3 words.py [ids]. Writes words.json."""
import difflib, json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.dirname(os.path.abspath(__file__))); os.makedirs('tmp', exist_ok=True)
M = os.environ['WHISPER_MODEL']  # path to ggml-large-v3-turbo-q5_0.bin
LINES = json.load(open('lines.json'))
ids = [l['id'] for l in LINES if os.path.exists(f"cut/{l['id']}.wav")]
def one(i):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'cut/{i}.wav', '-ar', '16000', '-ac', '1', f'tmp/{i}.wav'], check=True)
    subprocess.run(['whisper-cli', '-m', M, '-l', 'en', '-np', '-dtw', 'large.v3.turbo', '-nfa', '-ml', '1', '-sow', '-oj', '-of', f'tmp/{i}', '-f', f'tmp/{i}.wav'], check=True, capture_output=True)
    W = [[w['text'].strip(), w['offsets']['from'] / 1000, w['offsets']['to'] / 1000] for w in json.load(open(f'tmp/{i}.json'))['transcription'] if w['text'].strip()]
    # Whisper lets a word start inside a pause; the sound says when it really starts.
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', f'cut/{i}.wav', '-af', 'silencedetect=n=-38dB:d=0.1', '-f', 'null', '-'], capture_output=True, text=True).stderr
    starts = [float(x.split('silence_start: ')[1]) for x in log.splitlines() if 'silence_start' in x]
    ends = [float(x.split('silence_end: ')[1].split()[0]) for x in log.splitlines() if 'silence_end' in x]
    for a, b in zip(starts, ends):
        late = [w for w in W if a <= w[1] < b]
        after = next((w[1] for w in W if w[1] >= b), b + 0.3 * len(late))
        size = sum(len(w[0]) + 1 for w in late); done = 0
        for w in late:
            w[1] = round(b + (after - b) * done / size, 3); done += len(w[0]) + 1; w[2] = max(w[2], w[1] + 0.05)
    return i, spell(i, W), ' '.join(w[0] for w in W)

def spell(i, heard):
    """Gives every word of the script the time of the sound it lines up with, however the recognizer spelled it."""
    flat = lambda w: re.sub('[^a-z0-9]', '', w.lower())
    sound, when = '', []
    for n, (w, a, b) in enumerate(heard):
        c = flat(w); b = heard[n + 1][1] if n + 1 < len(heard) and heard[n + 1][1] - a < 0.8 else b
        sound += c; when += [a + (b - a) * k / len(c) for k in range(len(c))]
    words = next(l['text'] for l in LINES if l['id'] == i).split(); text = ''.join(map(flat, words))
    known = {x + k: when[y + k] for x, y, size in difflib.SequenceMatcher(None, text, sound, autojunk=False).get_matching_blocks() for k in range(size)}
    known.setdefault(0, 0); known[len(text)] = heard[-1][2]; keys = sorted(known)
    def time(p):
        lo = max(k for k in keys if k <= p); hi = min(k for k in keys if k >= p)
        return known[lo] if lo == hi else known[lo] + (known[hi] - known[lo]) * (p - lo) / (hi - lo)
    out, p = [], 0
    for w in words: out.append([w, round(time(p), 3), round(time(p + len(flat(w))), 3)]); p += len(flat(w))
    return out

old = json.load(open('words.json')) if os.path.exists('words.json') else {}
ask = sys.argv[1:] or ids
with ThreadPoolExecutor(2) as p: got = list(p.map(one, ask))
new = {i: w for i, w, _ in got}
out = {i: new.get(i) or old[i] for i in ids if i in new or i in old}
json.dump(out, open('words.json', 'w'), indent=0)
for i, W, text in got: print(i, 'HEARD', text, '\n  ', ' '.join(f'{w[0]}@{w[1]:.2f}' for w in W))
