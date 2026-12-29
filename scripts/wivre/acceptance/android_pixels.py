"""Catch incomplete WebView tiles that still have intact accessibility nodes."""

def tab_ink(screen, bounds):
    left, top, right, bottom = bounds
    # Exclude the outline and neighboring tiles. Every client tab caption is centered.
    dx, dy = (right - left) // 5, (bottom - top) // 5
    crop = screen.crop((left + dx, top + dy, right - dx, bottom - dy)).convert('L')
    counts = crop.histogram()
    area = crop.width * crop.height
    # Captions can occupy only 2% of a wide tile. Measure high-contrast
    # pixels against the local median instead of relying on a full-frame mean.
    cumulative = 0
    for level, count in enumerate(counts):
        cumulative += count
        if cumulative >= area / 2:
            break
    contrast = 50
    ink = sum(counts[:max(0, level - contrast)]) + sum(counts[min(256, level + contrast):])
    return round(ink / area, 4)


def mode_margin_break(screen, first, second):
    # The test forces the light theme. Peek just to the left of the option
    # cards. Between heading and footer, a contiguous dialog is lighter
    # than the surrounding overlay along this vertical sample line.
    left, top, _, bottom = first
    x = left - min(left // 2, (bottom - top) // 7)
    start = top - (bottom - top) // 4
    end = max(bottom, second[3]) - (bottom - top) // 6
    rail = screen.crop((x - 2, start, x + 3, end)).convert('L')
    broken = longest_break = 0
    for y in range(rail.height):
        line = rail.crop((0, y, rail.width, y + 1))
        if line.getextrema()[1] < 174:
            broken += 1
            longest_break = max(longest_break, broken)
        else:
            broken = 0
    return round(longest_break / rail.height, 4)
