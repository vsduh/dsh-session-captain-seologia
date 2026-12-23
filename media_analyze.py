#!/usr/bin/env python3
"""Analyze MAX media attachments for dsh-session-captain.

Usage:
  python media_analyze.py --media FILE --kind audio
  python media_analyze.py --media FILE --kind video --frames 4

Prints one JSON object as the last stdout line:
  {"ok": true, "kind": "video", "duration": 12.3, "transcript": "...",
   "language": "ru", "language_probability": 0.98,
   "frames": [{"path": "...jpg", "time": 1.2, "width": 1280, "height": 720}],
   "warnings": []}

faster-whisper (medium) transcribes audio; PyAV/Pillow extracts keyframes.
A missing audio track is normal for some videos and yields an empty transcript.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import traceback


def emit(obj):
    try:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
        sys.stdout.flush()
    except Exception:
        pass


def media_duration(path):
    """Duration in seconds, or 0 when unknown."""
    import av
    with av.open(path) as c:
        try:
            if c.duration:
                return float(c.duration) / float(av.time_base)
        except Exception:
            pass
        if c.streams.video:
            v = c.streams.video[0]
            if v.duration and v.time_base:
                return float(v.duration * v.time_base)
    return 0.0


def stream_counts(path):
    import av
    with av.open(path) as c:
        return len(c.streams.audio), len(c.streams.video)


def transcribe(path):
    """Return {text, language, language_probability, duration} or raise."""
    from faster_whisper import WhisperModel

    errors = []
    for device, compute_type in (("cuda", "float16"), ("cpu", "int8")):
        try:
            model = WhisperModel("medium", device=device, compute_type=compute_type)
            segments, info = model.transcribe(
                path,
                beam_size=1,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            parts = []
            for seg in segments:
                t = (seg.text or "").strip()
                if t:
                    parts.append(t)
            return {
                "transcript": " ".join(parts).strip(),
                "language": getattr(info, "language", None),
                "language_probability": round(float(getattr(info, "language_probability", 0.0) or 0.0), 3),
                "duration": round(float(getattr(info, "duration", 0.0) or 0.0), 2),
                "device": device,
            }
        except Exception as exc:  # CUDA OOM / missing driver / decode error -> try CPU
            errors.append("%s: %s" % (device, str(exc)[:500]))
            continue
    raise RuntimeError("whisper failed: " + " | ".join(errors)[-1000:])


def extract_frames(path, count, outdir):
    """Return (frames, warnings); frames are JPEG files below outdir."""
    import av
    from PIL import Image

    count = max(1, min(int(count or 1), 12))
    frames = []
    warnings = []
    duration = media_duration(path)
    with av.open(path) as c:
        if not c.streams.video:
            return [], ["no video stream"]
        vs = c.streams.video[0]
        if duration <= 0 and vs.duration and vs.time_base:
            duration = float(vs.duration * vs.time_base)
        # Middle-of-interval samples: 12.5%, 37.5%, 62.5%, 87.5% for 4 frames.
        if duration and duration > 0:
            targets = [duration * (i + 0.5) / count for i in range(count)]
        else:
            # Unknown duration: take the first frame, then decode a few more.
            targets = [0.0, 1.0, 2.0, 3.0][:count]
        for idx, target in enumerate(targets):
            try:
                c.seek(int(max(0.0, target) / float(vs.time_base)), stream=vs, backward=True)
                got = None
                for fr in c.decode(vs):
                    ft = fr.time if fr.time is not None else 0.0
                    if ft >= target - 0.05:
                        got = fr
                        break
                if got is None:
                    warnings.append("no frame at %.2fs" % target)
                    continue
                im = got.to_image().convert("RGB")
                im.thumbnail((1280, 1280))
                p = os.path.join(outdir, "frame-%d.jpg" % (idx + 1))
                im.save(p, "JPEG", quality=82)
                frames.append({
                    "path": p,
                    "time": round(float(got.time if got.time is not None else target), 2),
                    "width": im.width,
                    "height": im.height,
                })
            except Exception as exc:
                warnings.append("frame %d: %s" % (idx + 1, str(exc)[:200]))
    return frames, warnings


def main():
    ap = argparse.ArgumentParser(description="Analyze MAX audio/video attachment")
    ap.add_argument("--media", required=True)
    ap.add_argument("--kind", choices=["audio", "video"], required=True)
    ap.add_argument("--frames", type=int, default=4)
    ap.add_argument("--outdir", default="")
    ap.add_argument("--max-seconds", type=float, default=0.0)
    args = ap.parse_args()

    result = {"ok": True, "kind": args.kind, "duration": 0.0, "transcript": "",
              "language": None, "language_probability": 0.0, "frames": [], "warnings": []}
    outdir = args.outdir or tempfile.mkdtemp(prefix="max-media-analyze-")
    try:
        os.makedirs(outdir, exist_ok=True)
        if not os.path.isfile(args.media):
            raise RuntimeError("media file not found: " + args.media)
        audio_n, video_n = stream_counts(args.media)
        result["duration"] = round(media_duration(args.media), 2)
        if args.kind == "audio":
            if audio_n == 0:
                result["warnings"].append("no audio stream")
            else:
                tr = transcribe(args.media)
                result.update(tr)
                result["warnings"].extend([])
        elif args.kind == "video":
            if video_n == 0:
                result["warnings"].append("no video stream")
            else:
                frames, fw = extract_frames(args.media, args.frames, outdir)
                result["frames"] = frames
                result["warnings"].extend(fw)
            if audio_n == 0:
                result["warnings"].append("no audio stream")
            else:
                try:
                    tr = transcribe(args.media)
                    result.update(tr)
                except Exception as exc:
                    result["warnings"].append("transcription failed: " + str(exc)[:500])
        else:
            raise RuntimeError("unknown kind: " + args.kind)
        emit(result)
    except Exception as exc:
        result["ok"] = False
        result["error"] = str(exc)[:1000]
        result["traceback"] = traceback.format_exc()[-1000:]
        emit(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
