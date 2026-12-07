# /// script
# requires-python = ">=3.12"
# dependencies = ["ctranslate2==4.8.2", "sentencepiece==0.2.1"]
# ///
"""Refresh the offline Vietnamese glossary using the local Argos English-to-Vietnamese model."""

import argparse
import json
import re
from pathlib import Path

import ctranslate2
from sentencepiece import SentencePieceProcessor


JAPANESE = re.compile(r"[\u2e80-\u2fdf\u3005\u3040-\u30ff\u31c0-\u31ef\u3400-\u9fff\U00020000-\U000323af]+")


def clean_translation(source: str, translated: str) -> str:
    text = translated.replace('▁', ' ').strip(' _')
    glyphs = JAPANESE.findall(source)
    if glyphs and not re.search(r'[0-9]', source):
        text = re.sub(r'\b[0-9]{4,}\b', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    text = re.sub(r' +([,.;!?])', r'\1', text)
    if source[:1].islower() and text and not source.endswith(('.', '?', '!')):
        text = text[0].lower() + text[1:]
    missing = list(dict.fromkeys(glyph for glyph in glyphs if glyph not in text))
    return f"{text} ({'、'.join(missing)})" if missing else text


def study_strings(data: dict, reader: list) -> set[str]:
    strings = set()
    for entry in [*data["kanji"].values(), *data["components"].values()]:
        strings.update(entry.get(field, "") for field in ("keyword", "meaning", "story", "note"))
        strings.update(entry.get("also", ()))
        strings.update(meaning for meaning, _ in entry.get("means", ()))
        for word in entry.get("words", ()):
            if not word.get("vi"):
                strings.add(word["g"])
            strings.update(word.get("senses", ()))
            strings.update(word.get("lit", "").split("-"))
    strings.update(row[2] for row in reader if len(row) == 3)
    return {s for s in strings if re.search(r"[A-Za-z]", s)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True, help="extracted Argos English-to-Vietnamese package")
    parser.add_argument("--data", type=Path, default=Path("src/data"))
    parser.add_argument("--out", type=Path, default=Path("data/study-vi.json"))
    args = parser.parse_args()
    data = json.loads((args.data / "kanji.json").read_text(encoding="utf-8"))
    reader = json.loads((args.data / "words.json").read_text(encoding="utf-8"))
    previous = json.loads(args.out.read_text(encoding="utf-8")) if args.out.exists() else {}
    pending = sorted(study_strings(data, reader) - previous.keys(), key=lambda s: (len(s), s))
    if not pending:
        write_glossary(args.out, previous)
        return

    translator = ctranslate2.Translator(str(args.model / 'model'), device="cpu", compute_type="int8", inter_threads=2, intra_threads=4)
    tokenizer = SentencePieceProcessor(model_file=str(args.model / 'sentencepiece.model'))
    for offset in range(0, len(pending), 256):
        phrases = pending[offset:offset + 256]
        protected = []
        for phrase in phrases:
            glyphs = []

            def mark(match):
                glyphs.append(match[0])
                return f" {73100 + len(glyphs)} "

            protected.append((JAPANESE.sub(mark, phrase), glyphs))
        results = translator.translate_batch(
            tokenizer.encode([phrase for phrase, _ in protected], out_type=str),
            beam_size=2, max_batch_size=512, batch_type="tokens", max_decoding_length=150, replace_unknowns=True,
        )
        for phrase, (_, glyphs), result in zip(phrases, protected, results, strict=True):
            translated = tokenizer.decode(result.hypotheses[0]).strip()
            for i, glyph in enumerate(glyphs, 1):
                translated = translated.replace(str(73100 + i), glyph)
            previous[phrase] = translated or phrase
        write_glossary(args.out, previous)
        print(f"Translated {min(offset + 256, len(pending))} of {len(pending)} new strings", flush=True)


def write_glossary(path: Path, translations: dict[str, str]) -> None:
    cleaned = {source: clean_translation(source, text) or source for source, text in sorted(translations.items())}
    output = path.with_suffix('.tmp')
    output.write_text(json.dumps(cleaned, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    output.replace(path)


if __name__ == "__main__":
    main()
