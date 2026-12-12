const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;

export function characters(text) {
    return segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
}

// Only measure the current line of dialogue. The original frame stays intact.
export function splitPages(text, fits) {
    if (!text || fits(text)) return [text];
    const chars = characters(text);
    const pages = [];
    for (let start = 0; start < chars.length;) {
        const slice = end => chars.slice(start, end).join('');
        let low = start + 1;
        let high = Math.min(chars.length, start + 32);
        while (fits(slice(high))) {
            low = high;
            if (high === chars.length) break;
            high = Math.min(chars.length, start + 2 * (high - start));
        }
        while (low + 1 < high) {
            const mid = Math.floor((low + high) / 2);
            if (fits(slice(mid))) low = mid;
            else high = mid;
        }
        pages.push(slice(low));
        start = low;
    }
    return pages;
}

export function pageAtOffset(pages, offset) {
    for (let i = 0; i < pages.length - 1; i++) {
        if (offset < pages[i].length) return i;
        offset -= pages[i].length;
    }
    return pages.length - 1;
}

export function measureDialogue(line, text, previous) {
    const style = getComputedStyle(line);
    const key = [style.width, style.fontFamily, style.fontSize, style.fontWeight, style.fontStyle,
        style.lineHeight, style.letterSpacing, style.wordSpacing, style.wordBreak, style.lineBreak].join('|');
    if (previous?.key === key && previous.text === text) return previous;
    if (!parseFloat(style.width)) return { text, pages: [text] };

    // A sibling inherits the actual WebView font, punctuation wrapping and CG weight.
    const probe = line.cloneNode(false);
    probe.removeAttribute('data-ui');
    probe.removeAttribute('aria-live');
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, {
        position: 'absolute', visibility: 'hidden', pointerEvents: 'none', top: '0', left: '0',
        width: style.width, minHeight: '0', margin: '0',
    });
    const limit = Math.ceil(parseFloat(style.lineHeight) * 2);
    line.after(probe);
    try {
        const pages = splitPages(text, sample => {
            probe.textContent = sample;
            return probe.offsetHeight <= limit;
        });
        return { text, key, pages };
    } finally {
        probe.remove();
    }
}
