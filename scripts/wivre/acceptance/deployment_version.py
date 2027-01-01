"""Published deployment defaults may trail an unpublished app candidate."""

from pathlib import Path
import re

from wivre_version import BETA

ROOT = Path(__file__).resolve().parents[3]
match = re.search(r'^appVersion: "(1\.0\.0-beta([1-9][0-9]{0,2}))"$',
                  (ROOT / 'deploy/helm/Chart.yaml').read_text(), re.M)
if not match or int(match[2]) > BETA:
    raise ValueError('Expected a pinned Wivre image version in the Helm chart')
IMAGE_VERSION = match[1]
for name in ('deploy/compose.yaml', 'docker-compose.yml'):
    expected = '${WIVRE_IMAGE:-ghcr.io/tinelese/wivre:' + IMAGE_VERSION + '}'
    if expected not in (ROOT / name).read_text():
        raise ValueError(f'{name} must pin the same default image as Helm')

if __name__ == '__main__':
    print(IMAGE_VERSION)
