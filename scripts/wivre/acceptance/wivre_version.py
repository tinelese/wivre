"""Metadata for the current Wivre beta and a historical Android debug package."""
from pathlib import Path
import re


VERSION_FILE = Path(__file__).resolve().parents[3] / 'internal/build/VERSION'
VERSION = VERSION_FILE.read_text().strip().removeprefix('v')
match = re.fullmatch(r'1.0.0-beta([1-9][0-9]{0,2})', VERSION)
if not match:
    raise ValueError('Expected a Wivre beta version in internal/build/VERSION')
BETA = int(match[1])
VERSION_CODE = 1000 + BETA
ANDROID_PACKAGE = 'io.github.tinelese.wivre'
DEBUG_PACKAGE = f'{ANDROID_PACKAGE}.debug.beta{BETA}'
DEBUG_LABEL = f'Wivre Beta {BETA}'
DEBUG_LABEL_ZH = f'Wivre 测试版 {BETA}'


def debug_identity(beta):
    suffix = '' if beta == 9 else f'.beta{beta}'
    return (f'{ANDROID_PACKAGE}.debug{suffix}', f'1.0.0-beta{beta}-debug', 1000 + beta)


if __name__ == '__main__':
    print(VERSION)
