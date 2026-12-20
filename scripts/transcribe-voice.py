# Client voice notes (WhatsApp .ogg/.opus) to text. Language is detected (Urdu, Hindi, English...).
#   <venv python> -I scripts/transcribe-voice.py <audio file> <out.txt>
# Python with faster-whisper: D:\projects\voice-tool\tools\venv (set HF_HOME=D:\projects\voice-tool\tools\hf for the
# downloaded large-v3-turbo model). ffmpeg decodes the audio: the tool's own (tools/ffmpeg/bin, made by
# scripts/setup-local-tools.mjs) or SQSP_FFMPEG; never another project's ffmpeg (owner, 4 Dec 2026).
import sys, os, subprocess
import numpy as np
from faster_whisper import WhisperModel

FFMPEG = os.environ.get("SQSP_FFMPEG") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "ffmpeg", "bin", "ffmpeg.exe")
src, out = sys.argv[1], sys.argv[2]
raw = subprocess.run([FFMPEG, "-nostdin", "-v", "error", "-i", src, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                     capture_output=True, check=True).stdout
audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", download_root=os.environ.get("HF_HOME"))
segs, info = model.transcribe(audio, beam_size=5, vad_filter=True,
                              initial_prompt="Shopify website, Kestrel Labs, supplements, design, home page, product page, mockups, logo, colours")
lines = [f"[{s.start:6.1f}-{s.end:6.1f}] {s.text.strip()}" for s in segs]
with open(out, "w", encoding="utf-8") as fh:
    fh.write(f"# {os.path.basename(src)}  ({info.duration:.0f}s, language {info.language} {info.language_probability:.2f})\n" + "\n".join(lines) + "\n")
print("done", info.language, round(info.duration))
