English daily

## Daily A1 stories

The Stories tab releases three original stories at midnight in Riyadh. Older released days stay available. There is no live generation or voice-service dependency in the app: each story includes a prepared MP3 of its exact English text.

To add another week:

1. Keep `story-index.json`'s `first` unchanged. Add seven consecutive dates starting one day after the current `last`. Name the new file `story-pack-YYYY-MM-DD.json`, using the first of those seven dates.
2. Follow the existing pack format: each date maps to exactly three objects with `title`, `text`, and `audio`. The `audio` value is raw base64-encoded MP3 data, with no data-URL prefix. Write short A1 stories and use slow, clearly spoken English. Keep the written body identical to the narration.
3. Validate all new clips and update `last` to the seventh date. Commit the pack and updated index together. Existing packs, lessons, user progress, and plan do not need changes.
