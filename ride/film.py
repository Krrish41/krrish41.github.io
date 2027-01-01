"""Packs pictures in a row into short pieces of video, which the page decodes itself. See site/film.js.

A piece holds PIECE pictures, and its first one can be decoded without the ones before it. Nothing is around the video:
a piece starts with the number of bytes of each of its pictures (4 bytes each, lowest first), then the pictures follow.
ffmpeg has to be in the PATH or named in the variable FFMPEG.
"""
import os
import pathlib
import struct
import subprocess
import tempfile

PIECE = 12
# The same colors as the pictures: sRGB in, sRGB out. AV1 has 10 bits, so that the dark sky shows no bands, and its variance boost keeps the grain of the dark asphalt.
COLORS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-color_range", "tv"]
KINDS = {
    "av1": ["-pix_fmt", "yuv420p10le", "-c:v", "libsvtav1", "-preset", "4", "-g", str(PIECE), "-svtav1-params", "scd=0:enable-overlays=0:tune=0:enable-variance-boost=1", "-f", "ivf"],
    "h264": ["-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "slower", "-g", str(PIECE), "-keyint_min", str(PIECE), "-sc_threshold", "0", "-bf", "0",
             "-x264-params", "aud=1:repeat-headers=1", "-f", "h264"],
}


def write_film(rows, size, target, quality):
    """rows: the pictures as arrays (height, width, 3) of 16 bit numbers. Returns the number of pictures and the bytes of each kind."""
    width, height = size
    target.mkdir(parents=True, exist_ok=True)
    for old in target.glob("*.film"):
        old.unlink()
    with tempfile.TemporaryDirectory() as folder:
        outputs = []
        for kind, options in KINDS.items():
            outputs += ["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int", *options, *COLORS, "-crf", str(quality[kind]), f"{folder}/{kind}"]
        ffmpeg = subprocess.Popen([os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb48le",
                                   "-s", f"{width}x{height}", "-r", "30", "-i", "-", *outputs], stdin=subprocess.PIPE)
        count = 0
        for row in rows:
            ffmpeg.stdin.write(row.astype("<u2").tobytes())
            count += 1
        ffmpeg.stdin.close()
        if ffmpeg.wait():
            raise SystemExit("ffmpeg has failed")
        sizes = {}
        for kind, split in (("av1", split_ivf), ("h264", split_h264)):
            pictures = split(pathlib.Path(folder, kind).read_bytes())
            if len(pictures) != count:
                raise SystemExit(f"{kind}: {len(pictures)} pictures instead of {count}")
            for piece in range(0, count, PIECE):
                part = pictures[piece:piece + PIECE]
                data = struct.pack(f"<{len(part)}I", *map(len, part)) + b"".join(part)
                (target / f"{kind}-{piece // PIECE:02d}.film").write_bytes(data)
            sizes[kind] = sum(map(len, pictures))
    return count, sizes


def split_ivf(data):
    pictures, at = [], struct.unpack_from("<H", data, 6)[0]
    while at < len(data):
        size = struct.unpack_from("<I", data, at)[0]
        pictures.append(data[at + 12:at + 12 + size])
        at += 12 + size
    return pictures


def split_h264(data):
    """Each picture begins with an access unit delimiter (type 9)."""
    mark = b"\x00\x00\x00\x01\x09"
    starts = []
    at = data.find(mark)
    while at >= 0:
        starts.append(at)
        at = data.find(mark, at + 5)
    return [data[a:b] for a, b in zip(starts, starts[1:] + [len(data)])]
