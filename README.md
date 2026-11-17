# my-filler

## Export Chrome bookmarks

Select **Get Bookmarks** next to **Demo** to download `chrome-bookmarks.json`.
The UTF-8 JSON contains the complete array returned by Chrome's
`bookmarks.getTree()` API, including its root nodes, nested folders and all
fields returned by the API. It is not a copy of Chrome's internal bookmarks
file. The export stays local and does not change your bookmarks.

The extension requires Chrome's `bookmarks` permission to read the tree and
`downloads` permission to start the download and report failures.
