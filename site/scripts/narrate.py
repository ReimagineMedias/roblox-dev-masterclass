"""Build Beacon Yard lesson audio and sentence captions with local ComfyUI."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import wave

ROOT = Path(__file__).resolve().parents[2]
MEDIA = ROOT / "site/public/media"
SCRATCH = Path(tempfile.gettempdir()) / "beacon-narration"
COMFY = "http://127.0.0.1:8188"
SAMPLE_RATE = 24_000
PAUSE_FRAMES = int(SAMPLE_RATE * 0.18)
MIN_FREE = 1_000_000_000
MAX_BYTES = 1_500_000
SETTINGS = {
    "model_pack_name": "chatterbox",
    "max_new_tokens": 2000,
    "flow_cfg_scale": 0.7,
    "exaggeration": 0.4,
    "temperature": 0.7,
    "cfg_weight": 0.5,
    "repetition_penalty": 1.2,
    "min_p": 0.05,
    "top_p": 1.0,
    "seed": 12026,
    "use_watermark": False,
    "device": "default",
    "dtype": "auto",
    "attention_mode": "sdpa",
    "top_k": 1000,
    "normalize_loudness": True,
    "num_steps": 10,
    "cfg_scale": 1.0,
    "enable_chunking": False,
    "max_chars_per_chunk": 450,
    "chunk_combination_method": "concatenate",
    "silence_between_chunks_ms": 0,
}
PRONUNCIATIONS = {
    "API": "A P I", "APIs": "A P I's", "CFrame": "C frame", "CFrames": "C frames",
    "CI": "C I", "CPU": "C P U", "Ctrl": "control", "FBX": "F B X",
    "FPS": "frames per second", "GPU": "G P U", "GUI": "G U I",
    "HTTP": "H T T P", "HUD": "heads-up display", "JSON": "jay son",
    "MCP": "M C P", "PNG": "P N G", "RBXGeneral": "R B X General",
    "UI": "U I", "URL": "U R L", "VFX": "visual effects", "XP": "X P",
}


@dataclass(frozen=True)
class Lesson:
    module: str
    slug: str
    folder: str
    sentences: list[str]


def lessons() -> list[Lesson]:
    content = ROOT / "content"
    course = json.loads((content / "data/course.json").read_text(encoding="utf-8"))
    scripts = {}
    folders = set()
    for path in (content / "en").glob("*/*.mdx"):
        source = path.read_text(encoding="utf-8")
        blocks = re.findall(r"^<Narration([^>]*)>\s*(.*?)^</Narration>", source, re.M | re.S)
        if not blocks:
            if re.search(r"^<Narration\b", source, re.M):
                raise ValueError(f"{path}: malformed Narration block")
            continue
        if len(blocks) != 1:
            raise ValueError(f"{path}: expected one Narration block")
        attrs, script = blocks[0]
        folder = path.stem
        if attrs.strip():
            media = re.fullmatch(r"""\s+media=(["'])([\w-]+)\1\s*""", attrs)
            if not media:
                raise ValueError(f"{path}: unsupported Narration attributes {attrs!r}")
            folder = media[2]
        if folder in folders:
            raise ValueError(f"{path}: duplicate media folder {folder}")
        folders.add(folder)
        paragraphs = re.split(r"\n\s*\n", script.strip())
        sentences = []
        for paragraph in paragraphs:
            plain = re.sub(r"\s+", " ", paragraph).strip().replace("`", "")
            sentences.extend(re.split(r'''(?<=[.!?])\s+(?=[A-Z0-9“"'])|(?<=[.!?][”"'])\s+(?=[A-Z0-9“"'])''', plain))
        if not all(sentences):
            raise ValueError(f"{path}: empty Narration script")
        scripts[path.parent.name, path.stem] = Lesson(path.parent.name, path.stem, folder, sentences)

    order = {}
    for module_index, module in enumerate(course["modules"]):
        for lesson_index, item in enumerate(module["lessons"]):
            order[module["id"], item["id"]] = module_index, lesson_index

    def order_key(lesson: Lesson) -> tuple:
        base = re.sub(r"-\d+$", "", lesson.slug)
        fallback = order.get((lesson.module, base), (len(course["modules"]), 0))
        return (*order.get((lesson.module, lesson.slug), fallback), lesson.slug)

    return sorted(scripts.values(), key=order_key)


def api(path: str, data: dict | None = None) -> dict:
    request = urllib.request.Request(
        COMFY + path,
        data=None if data is None else json.dumps(data).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"ComfyUI {path}: {error.code} {error.read().decode()[:2000]}") from error


def synthesize(sentence: str, output_dir: Path, prefix: str) -> Path:
    spoken = re.sub(r"\b\w+\b", lambda match: PRONUNCIATIONS.get(match[0], match[0]), sentence)
    workflow = {
        "1": {"class_type": "ChatterboxTTS", "inputs": {**SETTINGS, "text": spoken}},
        "2": {"class_type": "SaveAudio", "inputs": {"audio": ["1", 0], "filename_prefix": prefix}},
    }
    prompt_id = api("/prompt", {"prompt": workflow})["prompt_id"]
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        history = api("/history/" + prompt_id).get(prompt_id)
        if history is not None:
            if history["status"]["status_str"] != "success":
                raise RuntimeError(f"ComfyUI job {prompt_id}: {history['status']}")
            audio = history["outputs"]["2"]["audio"][0]
            path = (output_dir / audio["subfolder"] / audio["filename"]).resolve()
            if not path.is_relative_to(output_dir.resolve()) or not path.is_file():
                raise RuntimeError(f"ComfyUI output not found in {output_dir}: {path}")
            return path
        time.sleep(0.25)
    raise TimeoutError(f"ComfyUI job {prompt_id} took over 300 seconds")


def ffmpeg(*args: str) -> subprocess.CompletedProcess:
    result = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", *args], capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors="replace"))
    return result


def loudness(path: Path) -> dict:
    result = ffmpeg("-i", str(path), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-")
    report = result.stderr.decode()
    return json.loads(report[report.rindex("{"):report.rindex("}") + 1])


def encode(source: Path, destination: Path) -> None:
    stats = loudness(source)
    normalizer = (
        "loudnorm=I=-16:TP=-1.5:LRA=11:"
        f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
        f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']}:linear=true"
    )
    for rate in ("64k", "56k", "48k"):
        ffmpeg("-y", "-i", str(source), "-af", normalizer, "-ac", "1", "-ar", str(SAMPLE_RATE),
               "-c:a", "libmp3lame", "-b:a", rate, str(destination))
        if destination.stat().st_size < MAX_BYTES:
            return
    raise ValueError(f"MP3 exceeds {MAX_BYTES:,} bytes at 48 kbps")


def stamp(frame: int) -> str:
    seconds, ms = divmod(round(frame * 1000 / SAMPLE_RATE), 1000)
    minutes, seconds = divmod(seconds, 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}.{ms:03}"


def available_space() -> None:
    free = shutil.disk_usage(MEDIA.parent).free
    if free < MIN_FREE:
        raise RuntimeError(f"Stopped: media drive has only {free:,} bytes free")


def validate(audio: Path, frames: int, word_count: int) -> dict:
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_name,channels,bit_rate",
         "-of", "json", str(audio)], check=True, capture_output=True, text=True,
    )
    info = json.loads(probe.stdout)
    duration = float(info["format"]["duration"])
    stream = info["streams"][0]
    if stream["codec_name"] != "mp3" or stream["channels"] != 1:
        raise ValueError("Output is not mono MP3")
    pause_aware_wpm = 60 * word_count / duration
    if abs(duration - frames / SAMPLE_RATE) > 0.10 or not 90 <= pause_aware_wpm <= 245:
        raise ValueError(f"Unexpected duration {duration:.2f}s ({pause_aware_wpm:.0f} words/min)")
    stats = ffmpeg("-i", str(audio), "-af", "astats,silencedetect=noise=-40dB:d=2", "-f", "null", "-")
    report = stats.stderr.decode()
    peak = float(re.findall(r"Peak level dB: ([-\d.]+)", report)[-1])
    integrated = float(loudness(audio)["input_i"])
    if peak >= -0.1 or "silence_start:" in report or abs(integrated + 16) > 0.8:
        raise ValueError(f"Audio check failed: peak {peak:.2f} dBFS, {integrated:.2f} LUFS, long silence {'silence_start:' in report}")
    return {"duration_s": round(duration, 2), "peak_dbfs": round(peak, 2), "lufs": integrated,
            "bitrate": int(stream["bit_rate"]), "bytes": audio.stat().st_size}


def render(lesson: Lesson, scratch: Path, overwrite: bool) -> dict:
    available_space()
    destination = MEDIA / lesson.folder
    mp3 = destination / "narration.mp3"
    vtt = destination / "narration.vtt"
    if not overwrite:
        if mp3.is_file() and vtt.is_file():
            saved = vtt.read_text(encoding="utf-8").splitlines()
            captions = [saved[index + 1] for index, line in enumerate(saved[:-1]) if " --> " in line]
            if captions != lesson.sentences:
                raise ValueError("Existing captions differ from the source. Use --overwrite to regenerate.")
            return {"status": "existing", "bytes": mp3.stat().st_size}
        if mp3.exists() or vtt.exists():
            raise ValueError("Incomplete existing media pair. Use --overwrite to regenerate.")

    with tempfile.TemporaryDirectory(prefix=f"{lesson.slug}-", dir=scratch) as work:
        work = Path(work)
        wav_path = work / "joined.wav"
        cues = ["WEBVTT", ""]
        cursor = 0
        prefix = f"beacon-{uuid.uuid4().hex}"
        with wave.open(str(wav_path), "wb") as joined:
            joined.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
            for index, sentence in enumerate(lesson.sentences):
                available_space()
                segment = synthesize(sentence, scratch / "output", f"{prefix}-{index}")
                try:
                    pcm = ffmpeg("-i", str(segment), "-ac", "1", "-ar", str(SAMPLE_RATE),
                                 "-c:a", "pcm_s16le", "-f", "s16le", "-").stdout
                finally:
                    segment.unlink()
                frames = len(pcm) // 2
                if frames < SAMPLE_RATE * 0.25:
                    raise ValueError(f"Sentence {index + 1} returned less than 250 ms of audio")
                joined.writeframesraw(pcm)
                cues.extend([f"{stamp(cursor)} --> {stamp(cursor + frames)}", sentence, ""])
                cursor += frames
                if index + 1 < len(lesson.sentences):
                    joined.writeframesraw(bytes(2 * PAUSE_FRAMES))
                    cursor += PAUSE_FRAMES

        encoded = work / "narration.mp3"
        encode(wav_path, encoded)
        metrics = validate(encoded, cursor, sum(len(sentence.split()) for sentence in lesson.sentences))
        available_space()
        destination.mkdir(parents=True, exist_ok=True)
        mp3_stage = destination / f".{prefix}.mp3"
        vtt_stage = destination / f".{prefix}.vtt"
        try:
            shutil.copyfile(encoded, mp3_stage)
            vtt_stage.write_text("\n".join(cues), encoding="utf-8", newline="\n")
            os.replace(vtt_stage, vtt)
            os.replace(mp3_stage, mp3)
        finally:
            mp3_stage.unlink(missing_ok=True)
            vtt_stage.unlink(missing_ok=True)

    return {"status": "ok", **metrics, "cues": len(lesson.sentences), "last_cue_end": stamp(cursor)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--module", action="append", help="Generate only this module ID (repeatable)")
    parser.add_argument("--lesson", action="append", help="Generate only this lesson slug (repeatable)")
    parser.add_argument("--list", action="store_true", help="List matching scripts without generating")
    parser.add_argument("--overwrite", action="store_true", help="Regenerate existing selected pairs")
    parser.add_argument("--scratch", type=Path, default=SCRATCH, help="Temp directory; ComfyUI must use its output subfolder")
    args = parser.parse_args()
    selected = [lesson for lesson in lessons()
                if (not args.module or lesson.module in args.module) and (not args.lesson or lesson.slug in args.lesson)]
    if not selected:
        parser.error("no matching Narration scripts")
    if args.list:
        for item in selected:
            print(item.module, item.slug, len(item.sentences), sum(map(len, item.sentences)))
        return
    scratch = args.scratch.resolve()
    if os.name == "nt" and scratch.drive.upper() != "C:":
        parser.error("scratch must be on C:")
    if not (scratch / "output").is_dir():
        parser.error(f"start ComfyUI with --output-directory {scratch / 'output'}")
    available_space()
    if "ChatterboxTTS" not in api("/object_info/ChatterboxTTS"):
        raise RuntimeError("ComfyUI does not expose the ChatterboxTTS node")
    failures = []
    for item in selected:
        available_space()
        try:
            print(json.dumps({"lesson": item.slug, "module": item.module, **render(item, scratch, args.overwrite)}), flush=True)
        except (ValueError, RuntimeError, TimeoutError) as error:
            print(json.dumps({"lesson": item.slug, "module": item.module, "status": "failed", "error": str(error)}), flush=True)
            failures.append(item.slug)
    if failures:
        raise SystemExit("Failed lessons: " + ", ".join(failures))


if __name__ == "__main__":
    main()
