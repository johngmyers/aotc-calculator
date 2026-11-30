## AI test-writing expectations

- For new UI tests involving translated text, use `makePigLatinTranslator()` from `tests/ui/pigLatin.ts`.
- Assert translated UI with hardcoded Pig Latin strings instead of deriving expected text by calling the translator.
- Add new `it` blocks at the end of the appropriate `describe` block.