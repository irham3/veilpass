"""python3 post.py cut | mix. `cut` trims the picked takes and sets the timing; `mix` puts voice, recorded effects and music together."""
import array, json, os, subprocess, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
run = lambda *a: subprocess.run(a, check=True, capture_output=True, text=True)
dur = lambda f: float(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f).stdout)
START, TAIL = 0.35, 2.6
# Quiet after each line: longer where a question or a reveal needs it.
GAP = {'a1': 0.85, 'a2': 0.8, 'a3': 0.95, 'b2': 0.9, 'c2': 0.9, 'd1': 1.1, 'd3': 1.0, 'e3': 0.9, 'f1': 0.95, 'g2': 1.0}
PACE = 0.92
# Seconds added to the breath between two sentences, in order.
REST = {'b1': [0.35, 0], 'd1': [0, 0.35, 0, 0.45], 'a1': [0.3], 'a3': [0.45, 0.35], 'b2': [0, 0.35], 'c1': [0.3, 0, 0, 0.35, 0.35, 0], 'c2': [0.25, 0.35, 0], 'd3': [0.3, 0, 0.4, 0], 'e1': [0, 0.35], 'e2': [0.3, 0.3], 'f1': [0.3, 0.35, 0.3], 'g1': [0.35, 0.3, 0, 0.3, 0], 'g2': [0.35, 0], 'h1': [0.4, 0, 0]}

def rest(i):
    """Lengthens the breath the take already has between two sentences. Never adds one inside a sentence."""
    log = run('ffmpeg', '-hide_banner', '-i', f'cut/{i}.wav', '-af', 'silencedetect=n=-38dB:d=0.1', '-f', 'null', '-').stderr
    marks = [float(x.split()[-1] if 'silence_start' in x else x.split('silence_end: ')[1].split()[0]) for x in log.splitlines() if 'silence_' in x]
    end = dur(f'cut/{i}.wav')
    breaths = [(a + b) / 2 for a, b in zip(marks[::2], marks[1::2]) if a > 0.2 and b < end - 0.15]
    want = REST.get(i, [])
    print(i, 'breaths at', [round(b, 2) for b in breaths], 'added', want)
    if not want: return
    assert len(breaths) == len(want), f'{i}: {len(breaths)} breaths for {len(want)} rests'
    edges = [0, *breaths, end]; f = []
    for n in range(len(edges) - 1):
        pad = f',apad=pad_dur={want[n]}' if n < len(want) else ''
        f.append(f'[0:a]atrim={edges[n]:.4f}:{edges[n+1]:.4f},asetpts=PTS-STARTPTS{pad}[p{n}]')
    parts = ''.join(f'[p{n}]' for n in range(len(edges) - 1))
    run('ffmpeg', '-y', '-i', f'cut/{i}.wav', '-filter_complex', ';'.join(f) + f';{parts}concat=n={len(edges)-1}:v=0:a=1[o]', '-map', '[o]', f'cut/{i}-r.wav')
    os.replace(f'cut/{i}-r.wav', f'cut/{i}.wav')

def cut():
    os.makedirs('cut', exist_ok=True)
    picks = json.load(open('picks.json')) if os.path.exists('picks.json') else {}
    t, T = START, {}
    for l in json.load(open('lines.json')):
        i = l['id']; src = f"takes/{i}-{picks.get(i, 0)}.wav"
        if not os.path.exists(src): continue
        trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
        run('ffmpeg', '-y', '-i', src, '-af', f'{trim},areverse,{trim},areverse,apad=pad_dur=0.06,atempo={PACE},aresample=48000', '-ac', '1', f'cut/{i}.wav')
        rest(i)
        d = dur(f'cut/{i}.wav'); T[i] = [round(t, 3), round(d, 3)]; t += d + GAP.get(i, 0.65); last = T[i]
        print(i, T[i], round(len(l['text'].split()) / d, 2), 'words/s')
    T['end'] = round(sum(last) + TAIL, 2)
    json.dump(T, open('timing.json', 'w'))

def loudness(f):
    return float([x for x in run('ffmpeg', '-hide_banner', '-i', f, '-af', 'ebur128', '-f', 'null', '-').stderr.splitlines() if ' I:' in x][-1].split()[1])

def music(m, T, C, ids, end):
    """The track is 81 bpm: four quiet bars, then the beat, and the same again. The beat enters with the tear, rests while
    the film says what VeilPass does not hide, and comes back when the ticket lands at the end."""
    bar = 240 / 81; quiet, beat = 4 * bar, 12 * bar; second = quiet + beat
    tear = next(t for t, n, _ in C if n == 'tear'); land = [t for t, n, _ in C if n == 'land'][-1]
    honest = tear + round((T['g1'][0] - 0.4 - tear) / bar) * bar
    parts = [(quiet - tear, tear, 0, 'q')]  # source start, length, place in the film, kind
    t = tear
    while t < honest - 0.01: d = min(beat, honest - t); parts.append((quiet, d, t, 'b')); t += d
    stop, back = land, []
    while stop > honest + 0.01: d = min(quiet, stop - honest); back.append(((second if len(back) % 2 == 0 else 0) + quiet - d, d, stop - d, 'q')); stop -= d
    parts += back[::-1] + [(second + quiet, end - land, land, 'b')]
    ins = []; f = []; last = sum(T[ids[-1]])
    for n, (a, d, at, kind) in enumerate(parts):
        ins += ['-ss', f'{a:.4f}', '-t', f'{d + 0.02:.4f}', '-i', 'sfx/raw/' + m['file']]
        g = m['gain'] * (m['intro'] if kind == 'q' else 1)
        f.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={g},afade=t=in:d=0.02,afade=t=out:st={d:.4f}:d=0.02,adelay={round(at * 48000)}S:all=1[m{n}]')
    lift = f"1+3.2*clip((t-{last})/0.6,0,1)"
    f.append(''.join(f'[m{n}]' for n in range(len(parts))) + f"amix=inputs={len(parts)}:normalize=0,equalizer=f=2500:t=q:w=1:g=-3,volume='{lift}':eval=frame,afade=t=in:d=0.4,afade=t=out:st={end - 0.9}:d=0.9,apad,atrim=0:{end}[o]")
    run('ffmpeg', '-y', *ins, '-filter_complex', ';'.join(f), '-map', '[o]', 'stems/music.wav')
    print('music', [(round(a, 2), round(d, 2), round(at, 2), k) for a, d, at, k in parts])

def mix():
    T, S = json.load(open('timing.json')), json.load(open('sfx.json')); end = T['end']; ids = [i for i in T if i != 'end']
    os.makedirs('stems', exist_ok=True)
    ins = []; f = []
    for n, i in enumerate(ids):
        ins += ['-i', f'cut/{i}.wav']; f.append(f'[{n}:a]adelay={int(T[i][0]*1000)}[v{n}]')
    chain = 'highpass=f=70,acompressor=threshold=-20dB:ratio=2:attack=12:release=160,equalizer=f=3200:t=q:w=1.1:g=1.5,loudnorm=I=-14.5:TP=-2:LRA=11,aresample=48000'
    f.append(''.join(f'[v{n}]' for n in range(len(ids))) + f'amix=inputs={len(ids)}:normalize=0,{chain},apad,atrim=0:{end},aformat=channel_layouts=stereo[o]')
    run('ffmpeg', '-y', *ins, '-filter_complex', ';'.join(f), '-map', '[o]', 'stems/voice.wav')
    ins = []; f = []; C = json.load(open('cues.json'))
    for n, (t, name, v) in enumerate(C):
        s = S[name]; src = 'sfx/raw/' + s['file']; a, d = s['from'], s['len']
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(d), '-i', src, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], capture_output=True).stdout
        top = max(map(abs, array.array('h', raw))) / 32768
        gain = 10 ** (s['peak'] / 20) / top * v
        ins += ['-ss', str(a), '-t', str(d), '-i', src]
        f.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={gain:.4f},afade=t=in:d=0.008,afade=t=out:st={max(0, d-0.18):.3f}:d=0.18,adelay={int(t*1000)}:all=1[e{n}]')
    f.append(''.join(f'[e{n}]' for n in range(len(C))) + f'amix=inputs={len(C)}:normalize=0,apad,atrim=0:{end}[o]')
    run('ffmpeg', '-y', *ins, '-filter_complex', ';'.join(f), '-map', '[o]', 'stems/sfx.wav')
    m = S.get('music')
    if m: music(m, T, C, ids, end)
    stems = ['voice', 'sfx'] + (['music'] if m else [])
    run('ffmpeg', '-y', *sum([['-i', f'stems/{s}.wav'] for s in stems], []), '-filter_complex', f'amix=inputs={len(stems)}:normalize=0,alimiter=limit=0.84:level=false,atrim=0:{end}[o]', '-map', '[o]', 'stems/mix.wav')
    print({s: loudness(f'stems/{s}.wav') for s in stems + ['mix']}, 'end', end)

{'cut': cut, 'mix': mix}[sys.argv[1]]()
