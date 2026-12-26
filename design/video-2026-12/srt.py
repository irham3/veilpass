"""python3 srt.py out.srt: subtitles from the script's own spelling and the measured word times. Breaks at sentence ends and near 42 characters per line."""
import json, re, sys
T, W = json.load(open('timing.json')), json.load(open('words.json'))
fix = lambda s: s.replace("I.D.s", "IDs").replace("I.D.", "ID").replace("X.L.M.", "XLM.").replace("I.P.", "IP").replace("veil pass dot dev, slash docs", "veilpass.dev/docs")
stamp = lambda t: f"{int(t//3600):02}:{int(t//60)%60:02}:{int(t)%60:02},{round(t%1*1000)%1000:03}"
norm = lambda w: re.sub(r'[^a-z0-9]', '', w.lower())
out = []
for l in json.load(open('lines.json')):
    i = l['id']; start, length = T[i]; raw = l['text'].split(); heard = W[i]
    # A spoken word keeps its time when the script and the recognizer agree on it; the rest is spread by length.
    times, k = [], 0
    for w in raw:
        hit = next((n for n in range(k, min(k + 4, len(heard))) if norm(heard[n][0]) == norm(w)), None)
        times.append(heard[hit][1] if hit is not None else None); k = hit + 1 if hit is not None else k
    chunks, now = [], []
    for n, w in enumerate(raw):
        now.append(n); text = ' '.join(raw[m] for m in now)
        stop = re.search(r'[.?]$', w) and w not in ('I.D.', 'I.P.') or w in ('I.D.',) and (n + 1 == len(raw) or raw[n + 1][0].isupper())
        if stop or (len(text) > 58 and w.endswith(',')) or len(text) > 74: chunks.append(now); now = []
    if now: chunks.append(now)
    begins = [next((times[m] for m in c if times[m] is not None), 0) for c in chunks]; begins[0] = 0
    for n, c in enumerate(chunks):
        a = start + begins[n]; b = start + (begins[n + 1] - 0.04 if n + 1 < len(chunks) else length + 0.25)
        text = ' '.join(raw[m] for m in c); text = fix(text) + ('.' if text.endswith('I.D.') else '')
        if len(text) > 42:
            cut = min((m.start() for m in re.finditer(' ', text)), key=lambda p: abs(p - len(text) / 2)); text = text[:cut] + '\n' + text[cut + 1:]
        out.append((a, b, text))
open(sys.argv[1], 'w').write('\n'.join(f"{n}\n{stamp(a)} --> {stamp(b)}\n{t}\n" for n, (a, b, t) in enumerate(out, 1)))
print(len(out), 'cues, shortest', round(min(b - a for a, b, _ in out), 2), 's')
