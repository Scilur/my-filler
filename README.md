# my-filler

## Export Chrome bookmarks

Select **Get All Bookmarks** next to **Demo** to download `chrome-bookmarks.json`.
The UTF-8 JSON contains the complete array returned by Chrome's
`bookmarks.getTree()` API, including its root nodes, nested folders and all
fields returned by the API. It is not a copy of Chrome's internal bookmarks
file. The export stays local and does not change your bookmarks.

The extension requires Chrome's `bookmarks` permission to read the tree and
`downloads` permission to start the download and report failures.

Select **Import Bookmarks** to browse the current Chrome profile's bookmarks in
a new tab. The first-level folders start expanded; deeper folders load only
when opened. This viewer does not import, change, or send bookmarks anywhere.
The viewer uses locally bundled Fancytree 2.38.5 (including jQuery UI 1.14.1)
and jQuery 3.7.1 assets, with their licenses included alongside the libraries.
Select one or more bookmarks or folders and use **Import Selected** to download
the selected branches as the same UTF-8 JSON format. The full bookmark tree is
read only when this button is used, so descendants in collapsed folders are
included without being loaded into the viewer.
