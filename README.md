# Ghost Total

**Code Olympics Winter 2026, Sprint**

A warehouse changes the code for a planter. Its catalogue also lists two kinds of mug under one code. The shop sells one mug and one planter, each for $840. Join the files on that code and the shop appears to have sold two mugs.

The row count still agrees. So does revenue. Ghost Total shows which records changed and by how much.

## Run

Download and extract the whole project. Open `index.html` in a recent desktop browser. Keep the two JavaScript files and the stylesheet next to it. The example runs offline. No install or server is needed.

1. With **Code** selected, four sales become four rows. Both totals are $1,999.60. The two errors add up to $1,680 in absolute changes.
2. Select **All sales**. This keeps the missing planter in the output, so the extra mug now raises the total by $840.
3. Choose **Item ID** as the first key on each side. Leave both second keys empty. Each sale now matches once.

The example is fictional. With your own files, choose the columns and check their meaning. A barcode shared across two systems may work when their internal product codes differ. A single match still could be the wrong product.

## Why the comparison works

For each sale, count how many reference rows share its key. A match count of two puts that sale in the output twice. Zero removes it in an inner join. A left join keeps one copy in that case.

Multiply the signed sale amount by the number of copies to get its contribution after the merge. Subtract the original amount to get the change. Adding the absolute value of each change shows how much moved, even if a refund offsets a sale. It measures the amount of reporting error. Actual cash losses are unknown.

The program never expands a join. An index of reference keys stores a count and the first three matching record numbers. For 30,000 sales and 30,000 references with the same code, a conventional join could create 900 million rows. Here the index needs just one entry.

The key check takes one pass over each file. Sorting the flagged sales costs O(f log f) for f exceptions. If exceptions exist, the program tries shared column names in sales file order, except the amount. It builds a separate index for each candidate until it finds one with exactly one match per sale. This can take one extra pass over both files for each shared column. It never switches keys for you.

## Input and limits

- Use two UTF-8 CSV files with comma separators. Each needs a unique header for every column and at least one data record. The limit per file is 1,000,000 bytes, 30,000 data records and 64 columns. Header names can have up to 100 UTF-16 code units after trimming.
- Quote a field to include commas or line breaks. Double a quote inside a quoted field. A header counts as record 1. The parser rejects empty physical records outside quoted text, mismatched widths and broken quotes.
- A key can have one or two columns. Case, spaces and leading zeros matter. An empty or all-whitespace component never matches. A tuple keeps a comma inside one field distinct from a boundary between fields.
- Use one currency with no symbol or thousands separators. Amounts take an optional minus sign, one to twenty whole digits and optionally one or two digits after a decimal point. The program stores integer hundredths as BigInt. The currency selector only changes the label.
- The check assumes one reference match per sale. It ignores unused reference records. It cannot judge whether a repeated sale in the original file was intentional. It never edits the input.
- The first 50 exceptions appear in order of absolute change. **Save findings** writes all exceptions to JSON. Money fields use integer strings in hundredths. The file includes flagged keys and record numbers. Keep it private if those identify customers.

## Tests

Run `node --test` from the project directory with Node.js 24. There are no package dependencies.

The tests cover parsing and arithmetic, including 200 seeded comparisons with a small independent join that creates each output row. They also check the example, the candidate key and the 900-million-row case. The three steps above are a separate browser check.

The [official counter](https://codeolympics.com/winter-2026/sprint_count.py) reports 300 lines across four application files. The tests and README are outside that count under the [Sprint rules](https://codeolympics.com/winter-2026/brief/).

## AI disclosure

OpenAI Codex designed the example, wrote the application and documentation, and ran local checks. A separate Codex agent wrote the initial test suite and found a multibyte file-size issue. The corrected parser checks encoded bytes. The browser also checks the file size before reading it. Codex used Playwright in a separate offline test environment to exercise the interface. The application uses only browser APIs and the included tests use only Node’s standard library.
