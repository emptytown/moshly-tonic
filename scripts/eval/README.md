# Evaluating key detection

```bash
pnpm eval -- scripts/eval/labels.example.csv --root /path/to/your/audio
```

- Input: a CSV with `file,key` per line. No audio ships with the repository; bring your own labelled set
  (for example GiantSteps Key, GTZAN-Key or your own library).
- Needs `ffmpeg` on the PATH for decoding. Only the first 60 s of each file are analysed, exactly like the app.
- Reports exact match, "truth in top 3", the MIREX weighted score (exact 1, fifth 0.5, relative 0.3, parallel 0.2)
  and how often the app flagged its own answer as ambiguous.
- Rows whose key cannot be parsed or whose file is missing are skipped and counted, never silently dropped.
