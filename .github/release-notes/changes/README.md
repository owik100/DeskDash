# Changes for each release

What a release changes, for the people who install it: one file per version, `windows/<version>.md` for DeskDash on
the PC (the `server-v…` tag, `<Version>` in Directory.Build.props) and `android/<version>.md` for the app (the
`android-v…` tag, `version` in mobile/app.json).

Write the next version's file while the work lands (create it under the version it will be released as), in plain
words, newest features first, fixes after. The release workflow puts it in the draft under how to install it, with
a link to the full list of commits. A test of the admin panel (web/admin/src/version.test.ts) checks that the file
for the current version is there, so a version raised without its changes stops the release in CI.
