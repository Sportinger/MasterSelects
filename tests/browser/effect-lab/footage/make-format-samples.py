# Makes the four short codec samples of the Supported-Formats picture (scripts/ui-shots/supported-formats.json)
# from dancer_stage_motion.mp4 beside this file: H.264 in MP4, H.265 in MOV, ProRes 4444 with alpha in MOV
# and HAP in MOV, together about 25 MB. They are not kept in the repository.
#   python3 -I make-format-samples.py [target folder]    (default /tmp/ms-format-samples; needs ffmpeg with
#   libx264, libx265, prores_ks and hap)
import os, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
source = os.path.join(here, 'dancer_stage_motion.mp4')
target = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ms-format-samples')
os.makedirs(target, exist_ok=True)

def make(name, *args, seconds='3'):
    out = os.path.join(target, name)
    subprocess.run(['nice', '-n', '19', 'ffmpeg', '-v', 'error', '-y', '-t', seconds, '-i', source, *args, '-an', out], check=True)
    print(out, os.path.getsize(out) // 1024, 'KB')

make('Dancer-H264.mp4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p')
make('Dancer-H265.mov', '-c:v', 'libx265', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error')
# The black stage turns transparent, so the picture's ProRes row is a real file with alpha.
make('Dancer-ProRes4444.mov', '-vf', 'scale=640:360,format=rgba,colorkey=0x000000:0.25:0.1,format=yuva444p10le',
     '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', seconds='2')
make('Dancer-HAP.mov', '-vf', 'scale=960:540', '-c:v', 'hap', '-format', 'hap', seconds='2')
