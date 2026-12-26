"""python3 tts.py lines.json out/ [device] [ids...]: the approved voice, line by line. On the CPU the model keeps its own half precision and needs about half the memory."""
import json, os, sys, time
from pathlib import Path
os.environ.setdefault("HF_HUB_OFFLINE", "1"); os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
import soundfile, torch
from voxcpm import VoxCPM
src, out, device, *ids = sys.argv[1:]
if device == "cpu": torch.set_num_threads(int(os.environ.get("THREADS", "6")))
REF = os.environ["VOICE_REF"]  # a recording of the designed voice, kept outside the repository
model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False, optimize=False, device=device)
# From take 2 on, a letter that got slurred is spelled the way it sounds.
SAY = json.loads(Path('say.json').read_text()) if Path('say.json').exists() else {}
takes = [int(x) for x in os.environ.get("TAKES", "0").split()]
for take in takes:
    for i, line in enumerate(json.loads(Path(src).read_text())):
        file = Path(out) / f"{line['id']}-{take}.wav"
        if (ids and line["id"] not in ids) or file.exists(): continue
        torch.manual_seed(7 + 101 * take + i); t = time.time()
        audio = model.generate(text=f"({line['style']}){SAY.get(line['id'], line['text']) if take >= 2 else line['text']}", reference_wav_path=REF, cfg_value=3.0, inference_timesteps=16)
        soundfile.write(file, audio, model.tts_model.sample_rate)
        print(f"DONE {file} {len(audio) / model.tts_model.sample_rate:.2f}s took {time.time() - t:.0f}s", flush=True)
