# Random map ratings and reports

After a random map, players can rate it 1–5 stars or report a problem. Reports can also be sent from the pause menu, for maps that can't be finished. Each answer becomes one row in a Google Form's response sheet.

- Code: [`src/feedback.js`](../src/feedback.js), wired in `src/main.js`. Tests: `tests/feedback.test.js`.
- Until [`feedback.json`](../feedback.json) is filled in, the game doesn't show any of this.

## Setup (once)

1. Create a form at [forms.new](https://forms.new) with four **Short answer** questions, none of them required, in this order: `Map`, `Rating`, `Problem`, `Details`.
2. In **Settings → Responses**, set *Collect email addresses* to **Do not collect** and leave *Limit to 1 response* off, so answering needs no Google account. If the form asks, let **anyone** with the link respond, and publish it.
3. In the **Responses** tab, choose **Link to Sheets**.
4. From the **⋮** menu, choose **Get pre-filled link**. Type `map`, `rating`, `problem` and `details` into the matching questions, then **Get link** and copy it.
5. The link looks like `https://docs.google.com/forms/d/e/FORM_ID/viewform?usp=pp_url&entry.111=map&entry.222=rating&…`. In `feedback.json`, set `form` to `https://docs.google.com/forms/d/e/FORM_ID/formResponse` and each field to its `entry.…` name.
6. Send one rating from the game and check that a row appears. Google doesn't tell the game whether a form accepted an answer, so a wrong field name would lose answers silently.
7. Update the Play data safety form as described in [`store/README.md`](../store/README.md).

The form's address ships inside the game, so anyone could post junk to it. If that happens, make a new form and update `feedback.json`.

## Reading the sheet

| Column | Meaning |
| --- | --- |
| Map | The map code |
| Rating | 1–5, empty for a report |
| Problem | `impossible`, `stuck`, `par`, `looks` or `other`, empty for a rating |
| Details | Theme, par, shots, `holed out` / `picked up` / `still playing`, platform and game version |

To look at a map, check out the version it was played on and rebuild it:

```bash
node -e "import('./src/random-map.js').then(({ randomLevel }) => { const l = randomLevel('GR33N'); console.log(l.theme, 'par', l.par); console.log(l.map.join('\n')); })"
```

A later change to the generator can turn the same code into a different map, which is why the version is in every row.
