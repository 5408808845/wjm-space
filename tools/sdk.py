"""Fetch the pinned, public, x86-64 Streamline SDK. Verify the GitHub release digest before use."""
import concurrent.futures as pool
import hashlib
import pathlib
import subprocess
import zipfile
import time

root = pathlib.Path(__file__).resolve().parents[1] / '.build'
root.mkdir(exist_ok=True)
url = 'https://github.com/NVIDIA-RTX/Streamline/releases/download/v2.14.16/streamline-sdk-v2.14.16.zip'
digest = '32041e51db0cab709a271b72a352281b690c2abbd669a827809401a5dd23956b'
size, step = 276016170, 4*1024*1024
path = root / 'sdk-v2.14.16.zip'
def valid(p):
    return p.exists() and p.stat().st_size == size and hashlib.sha256(p.read_bytes()).hexdigest()==digest
def part(i):
    file = root / f'chunk{i:04}'
    end = min(i+step, size)
    if file.exists() and file.stat().st_size == end-i: return file
    for t in range(7):
        run = subprocess.run(['curl.exe','-fLsS','--connect-timeout','12','--max-time','65','--range',f'{i}-{end-1}',url,'-o',str(file)])
        if run.returncode == 0 and file.stat().st_size == end-i: return file
        time.sleep(t+1)
    raise OSError(f"Cannot retrieve range {i}..{end-1}")
if not valid(path):
    with pool.ThreadPoolExecutor(max_workers=5) as ex, path.open('wb') as f:
        for n, chunk in enumerate(ex.map(part, range(0, size, step))):
            f.write(chunk.read_bytes())
            if n%10==0: print(f'{f.tell()/size:.0%}',flush=True)
    if not valid(path): raise OSError('Invalid SDK digest')
    for i in range(0,size,step): (root / f'chunk{i:04}').unlink(missing_ok=True)
with zipfile.ZipFile(path) as z:
    z.extractall(root/'sdk')
print('Verified and extracted Streamline 2.14.16')
