# ONE VIDEO OF THE WHOLE SITE (28 Nov 2026, owner: "one video for desktop and a separate one for phone"). Joins the
# page scroll videos (scroll-video.py) into one, with a short title card before each page (page name, "page n of N").
# Writes <out>.mp4 (good quality, to send) and, with a size limit, <out>-web.mp4 (two-pass, under the limit).
#   python -I squarespace/join-videos.py <ffmpeg> <videos dir> <desktop|phone> <out base> <limit MB> <slug:Name> ...
import os
import re
import subprocess
import sys
import tempfile

FONT = 'C\\:/Windows/Fonts/segoeuib.ttf'
FONT2 = 'C\\:/Windows/Fonts/segoeui.ttf'


def run(ff, *a):
    subprocess.run([ff, '-y', '-v', 'error', *a], check=True)


def probe_of(ff):
    """ffprobe next to the given ffmpeg (any letter case: ffmpeg.exe / ffmpeg.EXE)."""
    d, b = os.path.split(ff)
    return os.path.join(d, re.sub('ffmpeg', 'ffprobe', b, count=1, flags=re.I))


def size_of(ff, clip):
    out = subprocess.run([probe_of(ff), '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                          'stream=width,height', '-of', 'csv=p=0', clip], capture_output=True, text=True, check=True).stdout
    w, h = out.strip().split(',')[:2]
    return int(w), int(h)


def main():
    ff, vdir, device, out, limit = sys.argv[1], os.path.abspath(sys.argv[2]), sys.argv[3], sys.argv[4], float(sys.argv[5])
    pages = [a.split(':', 1) for a in sys.argv[6:]]
    w, h = size_of(ff, os.path.join(vdir, f'{pages[0][0]}-{device}.mp4'))
    big = max(28, w // 18)
    tmp = tempfile.mkdtemp(prefix='join-')
    parts = []
    for i, (slug, name) in enumerate(pages, 1):
        card = os.path.join(tmp, f'card-{i:02d}.mp4')
        label = f'Page {i} of {len(pages)}  ·  {"Desktop" if device == "desktop" else "Phone"}'
        vf = (f"drawtext=fontfile='{FONT}':text='{name}':fontcolor=white:fontsize={big}:x=(w-text_w)/2:y=(h-text_h)/2-{big // 2},"
              f"drawbox=x=(iw-{big * 2})/2:y=ih/2+{big // 2 + 6}:w={big * 2}:h=3:color=0xF26722:t=fill,"
              f"drawtext=fontfile='{FONT2}':text='{label}':fontcolor=0xB8BABE:fontsize={max(14, big // 3)}:x=(w-text_w)/2:y=h/2+{big // 2 + 24}")
        run(ff, '-f', 'lavfi', '-i', f'color=c=0x121315:s={w}x{h}:r=30:d=1.6', '-vf', vf, '-c:v', 'libx264', '-preset', 'slow',
            '-crf', '18', '-pix_fmt', 'yuv420p', card)
        parts += [card, os.path.join(vdir, f'{slug}-{device}.mp4')]
    lst = os.path.join(tmp, 'list.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        f.write(''.join(f"file '{p.replace(chr(92), '/')}'\n" for p in parts))
    full = f'{out}.mp4'
    run(ff, '-f', 'concat', '-safe', '0', '-i', lst, '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p',
        '-r', '30', '-movflags', '+faststart', '-an', full)
    dur = float(subprocess.run([probe_of(ff), '-v', 'error', '-show_entries', 'format=duration',
                                '-of', 'csv=p=0', full], capture_output=True, text=True, check=True).stdout.strip())
    print(f'{full}: {dur:.0f}s, {os.path.getsize(full) / 1e6:.1f} MB')
    if limit > 0 and os.path.getsize(full) > limit * 1e6:
        web = f'{out}-web.mp4'
        kbps = int(limit * 0.92 * 8000 / dur)
        log = os.path.join(tmp, 'pass')
        common = ['-i', full, '-c:v', 'libx264', '-preset', 'slow', '-b:v', f'{kbps}k', '-pix_fmt', 'yuv420p', '-passlogfile', log, '-an']
        run(ff, *common, '-pass', '1', '-f', 'mp4', os.devnull if os.name != 'nt' else 'NUL')
        run(ff, *common, '-pass', '2', '-movflags', '+faststart', web)
        print(f'{web}: {os.path.getsize(web) / 1e6:.1f} MB ({kbps} kbit/s)')


if __name__ == '__main__':
    main()
