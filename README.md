<p align="center"><img src="./public/icon.png" width="72" alt=""></p>
<h1 align="center">ReadEx</h1>
<p align="center"><strong>Ask a question in a PDF. Check the evidence. Keep the page with your notes.</strong></p>
<p align="center">
  English · <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="https://github.com/ZX-Chan/ReadEx/releases">Downloads</a> ·
  <a href="./docs/metadata.md#english">Venues and rankings</a> ·
  <a href="./docs/reader-guide.zh-CN.md">Reading guide (中文)</a>
</p>

![The ReadEx reader shows Figure 1 alongside Buddy’s answer about Table 2. The next question points to pages 2 and 3.](./docs/assets/readex-reader-en.png)

*Sample paper and simulated response. Figure 1 is on page 2 and Table 2 is on page 3. The composer shows both sources before you send the question.*

## Try it with one table

Suppose a paper claims that a position prior improves retrieval. You want to see how much it helps.

1. **Open the paper.** Drop a PDF into the library and double-click it. To set up Buddy, open **Settings → Models & connections**, add a preset and assign it to **Reader Q&A** under **Role Bindings**. Select **+ API Provider** for an OpenAI-compatible endpoint or **+ Local CLI** to use an installed command-line tool.
2. **Ask a question you can check.** In **Auto**, type “In Table 2, where does the position prior help most?” Look for the table and page number above the draft. Click the token estimate to preview the excerpts.
3. **Check the numbers.** In the example, News gains 12.0 percentage points and Articles gains 11.9. The difference is just 0.1 points. Open **Check sources**, inspect the table, then ask “Did the authors report confidence intervals?” Use `Alt+←` to return to your place.
4. **Keep your conclusion.** Save the answer to a note or copy it with the supporting quotes and page numbers. A text match can locate a claim. It takes a closer look at the experiment to decide whether the claim holds.

## Give Buddy the right context

| While reading | Try this |
| --- | --- |
| A paragraph needs explaining | Choose **Passage** and check the excerpt as you scroll. Pin it to keep asking about it while you look elsewhere. |
| A follow-up spans two pages | In **Auto**, check the cited pages. If the last question concerned a different page, you can switch the focus before sending. |
| A figure is several pages away | Hover over a recognized reference to preview it. Click to jump. Mention “Figure 1 and Table 2” in a question to bring in the associated text. |
| You want to keep reading before asking | Select a line and choose **Ask later**. Buddy can flag a possible clue when a figure number or a distinctive term comes up again. Compare both quotes or mark the question solved. |
| A claim needs checking | Select a sentence in the reply and choose **Review**. Compare the cited page, numbers and conditions with the original. |
| Two percentages seem hard to compare | Select a number and click **Compare**. After you confirm the metric, unit and direction, ReadEx shows both the absolute and relative change. Going from 69% to 81% adds 12 percentage points, or about 17.39% relative to the baseline. |
| You need a curve or a formula in the original layout | Hold `Alt` and drag over the relevant area. Check the crop and use an image-capable model. In **Auto**, a crop on its own defaults to **Attachments** for that turn. |
| You want to check the method against an ablation | Open the outline with `Ctrl+Shift+O` and pick the two sections. You can reuse that pair from the answer. |
| You remember an experiment but forgot the title | In the library, press `/` once, type `hey` and press Enter. Type a clue in the search window for local matches. Press Enter again to ask Buddy to narrow the list. |

Detection depends on the PDF text layer. Scans, columns and tables split across pages can confuse it. Check the preview, select the exact text or attach a crop. **A figure number includes text only. You decide when to send an image.**

Edit an earlier question or select **Retry in a new chat** to try a different approach. **Back to original chat** returns to that question with the rest of the discussion intact. Retrying the latest answer stays in place. If you stop the retry or it fails, the previous answer returns.

Scroll up to read while Buddy writes. Click the down arrow to follow the reply again.

## Compare two papers without losing your place

In the reader, open **Compare**. Search your library by title, author, year, tag or DOI. **Attach** adds the other paper’s metadata and available abstract or overview excerpts to the current draft. **Draft comparison** prepares an editable question. If you already have a draft or conversation, it stays in its own chat.

For a closer comparison, highlight a passage in each paper. Choose **Compare → Highlights → Pick passages** to read them together with page numbers. **Draft question** selects **Attachments only**. The model receives the two excerpts and their sources when you send, with no surrounding PDF text or chat history.

Open **History → Drafts** to search unsent questions and attachment names. Pick **Editing** to resume an earlier edit. Each conversation keeps its own pinned reading position. If a send fails while you’re writing the next question, **Swap drafts** keeps both questions and their files separate. Drafts stay in memory until the paper tab closes.

## Organize while you read

Open a paper from your library and click **Organize** above Buddy’s input. You can also type `tag: RAG, reproduce` or `file under: Retrieval/Reranking`. When the local action hint appears, press Enter to review the tags and full folder path. New folders are marked in the preview. Applying keeps existing tags and folders. **Undo** is available until you close the result.

For a batch, open **Buddy → Papers**, select the papers and choose **Organize**. To ask for suggestions, try the topic folder or tag example below the input. Use the pencil to edit individual proposals or uncheck papers to leave them unchanged.

Switch back to Buddy after editing your library and you’ll see the latest titles, tags and folders. Your draft and selection stay in place. If a selected paper is missing, review the selection before sending. This check runs locally.

In a PDF, try `go to page 3`, `reminder: Check the baseline in Table 2` or `read later`. These commands run locally. Ordinary questions still go to your model.

## Pick up where you left off

![Morning at Cape Light. The library is in Shelf view. The cat at the bottom left opens the focus timer.](./docs/assets/readex-shelf-en.png)

*ReadEx v1.4.0 shelf view with sample records.*

Click the miniature landscape in the top bar to open **Theme gallery**. Under **Reader layout**, choose **Book** to read each reply under a numbered question. Switch back to **Original** at any time. Your PDF zoom, scenery and draft stay in place.

Workspaces and sidebars use short transitions. For instant switching, turn off **Interface animations** in **Settings → General & Appearance**. ReadEx also respects your system’s reduced motion preference.

Pair Pine Lake by day with Rainy Books at night. Or turn on **New scene daily** and choose the scenes to rotate. Click the header illustration to wake the jellyfish in Whale Room or fly a paper plane from Cloud Post. Choose **Use classic** in the gallery for a plain background. Click the same button again to restore your scene, pair or rotation. In the library, you can switch from **Shelf** back to **List** at any time.

Choose a tabby, a bunny, a red panda or a penguin under **Reading companion**. Give it a name and click it in the library to start the focus timer.

Play a sound from the scenery window or focus timer. All eight soundscapes are synthesized locally and start only on a click. They fade out when the timer ends or after 30 minutes without a timer. Use the waveform in the top bar to stop early.

Press `F1` to see commands for the current page. Try “lamp” in a PDF or “shelf” in the library. Under **Scenes**, preview with the arrow keys. Press Enter to apply or Esc to go back. Press `Ctrl+K` to search papers, note contents and open tabs.

- **Find a paper by its figure.** Use the book icon on a pinned crop to preview and save a thumbnail on the cover. Click the page number beside the authors to return to the figure. The brush on a cover lets you choose a landscape or restore the automatic design.
- **Keep a figure in view.** Press `Alt+P` and drag over the figure, or choose **Pin** in its preview. Move, zoom or minimize it while reading another page. Only **Add to draft** puts this image into your question.
- **Settle in for a few pages.** Press `Alt+I` for immersive reading. On a wide screen the landscape frames the paper. You can even scroll over the scenery. Click **Ask Buddy** in the bottom bar to bring back your draft. Press `Alt+I` again to restore the previous layout.
- **Follow one column.** Press `Alt+R` in the PDF, point at a sentence and press `Alt+L` to lock the guide. Check the temporary underline. Choose **Just this sentence** to draft a question without sending previous messages or surrounding paragraphs. Hold `Alt+O` to see the original page colors.
- **Check an abbreviation.** Select it to see a definition found in the paper and its page. Open the list if several definitions match. Press `F1` and choose **Paper abbreviations** to copy names with page numbers.
- **Navigate folders.** Use ← and → to collapse and expand collections, note folders and PDF sections. Search can find notes and headings inside folded branches.
- **Browse notes.** Click a note to preview it alongside the directory. Use ↑ and ↓ to browse. Double-click, press Enter or choose **Edit** to open the editor in a tab. You can still write directly in the PDF sidebar.
- **Compare quotes.** Highlight or underline passages using the text selection toolbar. Click the colored tab beside a highlight or the underline itself to change pens or leave a note. In Buddy, open **Pick highlights**, name the pens, filter by color and click **Add to draft**. The scope switches to attachments only. Choose **Copy with pages** to take the quotes elsewhere.
- **Take your marks with you.** In **Export PDF**, choose highlights or underlines, then **Save a copy**. The copy keeps existing PDF content and toolbar annotations. ReadEx notes and Buddy conversations stay local.
- **Leave yourself a question.** Click **Reminder** to mark a page. Open the **Reading list** to jump back to it or find papers you set aside with **Read later**.
- **Test your recall.** Save a Buddy answer to **Recall cards**. Try answering the original question before you turn the card over. Turn a passage into a postcard with your own note and a page stamp. Choose **Add to album**. In **Reading list → Album**, search your notes, draw a card or click a page number to reopen the paper.

Covers use local bibliographic data. Making postcards and reviewing saved answers on this device require no model calls.

## Find the right publication

![ReadEx library showing both FSE conferences, independent conference grades and journal levels.](./docs/assets/readex-library-en.png)

*The library uses fictional papers, sample DOIs and simulated catalog responses. Expand **Venue evidence** to inspect the registered title, issue and matching fields.*

Import PDFs or Zotero records, or add a paper by DOI, arXiv ID or ACL Anthology paper link. Organize papers with folders, tags and saved filters. Explore coauthors, shared topics and linked notes in the graph.

- **Refresh** checks incomplete records, preprints and selected legacy abbreviations. For conflicts, choose **Filter → To review**, select the paper and open **Review metadata**. Compare the sources and choose which fields to apply.
- **ACL is a CCF A conference.** ReadEx uses proceedings titles and ACL Anthology identifiers to distinguish long papers, short papers and Findings. Expand **Venue evidence** to open the original paper record.
- **Look up a reference.** ReadEx checks the full DOI first. When several records might match, compare the authors, years and publication details before opening a paper.
- **Attach the PDF later.** Choose **Attach PDF** in the record, enlarge the first page to check the title and identifier, then save a copy. Your original file, notes and metadata stay intact.
- **Paste an identifier into search.** Use **Exact record** to match a DOI, arXiv ID or ACL Anthology link. Switch to **PDF mentions** to search the indexed text, including references. A standalone identifier sent to `hey` also runs locally.
- **Full names come first.** Foundations of Software Engineering appears as **FSE · SE** and Fast Software Encryption as **FSE · Crypto**. For an older record with only an acronym, ReadEx checks the DOI and leaves the grade blank if it cannot verify the venue.
- **Rankings stay separate.** ReadEx shows CCF and ICORE for conferences and supports CCF and the Norwegian Register for journals. Missing matches are left ungraded. See [matching rules, editions and attribution](./docs/metadata.md#english).

## What leaves your computer

| Action | Data and usage |
| --- | --- |
| Previewing references, saving questions, looking for clues, checking sentences, comparing numbers, writing ordinary notes and matching rankings | Runs locally. Automatic translation and overviews follow their own settings. |
| **Organize** and commands marked as local | No model call. Tags, favorites and folders follow your library sync settings. Reminders and the reading list stay on this device. |
| The library Buddy folder and tag examples | With the original prompt and no attachments, suggestions use selected paper metadata, abstract or overview excerpts, tags and folder information. No PDF text, conversation history or separate context decision request. |
| **Ask about both** | Preview locally. **Send to Buddy** shares the question and the two quotes. It leaves out the full paper, chat history, images and unsent draft. |
| Sending a question, regenerating, generating an overview, refining annotations with AI, asking a natural-language question in `hey` or testing a connection | Uses the configured service. Requests can include the question, excerpts, recent conversation or attachments. Full-text mode provides the entire extractable text for that turn. |
| Displaying a venue with an ambiguous name | ReadEx can send its DOI to Crossref and, if enabled, OpenAlex. Title and author checks run locally. The result is cached on this device. |
| Looking up metadata, citation counts or translations | The relevant service may receive titles, DOIs or text for translation. Metadata lookup uses public catalogs. Automatic title translation on import can use model credits if configured to use AI. |
| Cloud sync | Optional. Syncs library records, notes, graph data and PDFs to your GitHub repository according to your settings. Use a private repository for personal work. Uploads to public repositories require explicit confirmation. |

Edit prompts in **Settings → Buddy & overviews**. Find local chat warm-up under **Models & connections**. Warm-up starts the client without submitting a question or paper. A local CLI can still use a remote model and consume quota. Token estimates exclude some provider overhead, images and output. [Codex and agy timing notes (中文)](./docs/cli-latency.zh-CN.md)

## Settings and batch tools

- Search Settings for “custom columns”, “Codex”, “prompts” or “backup”. Use the arrow keys to choose a result and Enter to focus the control. Esc clears the search, then closes Settings.
- In the library, open **Batch tools** and choose the selected papers, filtered results or entire library. Check the model, skipped items and estimated usage before generating missing overviews. Enable automatic overviews and title translation separately on each device. Reader tabs share one queue. Turning off automatic overviews stops unsent requests.
- Open **Sync & backup** to pause automatic sync or compare conflicting paper remarks. Merge drafts stay on this device. Standalone rich-text notes use the latest edit time, so sync both ways before editing on a different device.
- If papers appear on a second device without their PDFs, open **Sync & backup** there and choose **Retry sync**. ReadEx skips files already on that device. Expand a shared download error to see the affected files.
- The Windows app checks for updates at launch. Download in the background, cancel or install later. Manage reminders in **Network & updates**. ReadEx clears its installer cache after a successful upgrade.

## Install or build

Check [Releases](https://github.com/ZX-Chan/ReadEx/releases) for Windows installers. This README describes the source tree, which may include changes since the latest release.

Use Node.js 24 and npm for development. The desktop app uses Electron, React, TypeScript, PDF.js and SQLite.

```sh
git clone https://github.com/ZX-Chan/ReadEx.git
cd ReadEx
npm ci
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check the app and build into `dist/` |
| `node --test "tests/*.test.ts" "tests/*.test.mjs"` | Run unit and integration tests |
| `npm run test:reader` | After building, run the isolated Electron reader test in a desktop session with simulated replies and no API key |
| `npm run electron:build` | Build local installers in `release/` |

## Credits and license

ReadEx is an independent fork of [PaperQuay v0.1.26](https://github.com/WangQrkkk/PaperQuay) with no official affiliation to the upstream project. Code is licensed under [AGPL-3.0-only](./LICENSE). See the [trademark notice](./TRADEMARKS.md) and [directory data credits](./docs/metadata.md#english).
