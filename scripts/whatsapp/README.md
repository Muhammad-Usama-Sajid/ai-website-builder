# Reading a WhatsApp Desktop chat (owner's OK needed each time; 30 Nov 2026, Kestrel)
WhatsApp Desktop (WebView2) keeps chats encrypted on disk, but Windows UI Automation can read what the window shows.
Read-only: never type in the message box; Esc with no menu open CLOSES the chat.
- Text: `$env:WAPID = (Get-Process msedgewebview2 | ? MainWindowTitle -match 'WhatsApp' | select -First 1).Id;
  powershell -File wa-read.ps1 -Out dump.txt` (open the chat first; scroll with the mouse wheel to load older messages).
- Document: invoke the "Save as..." button of the file bubble, then the Save As dialog: focus it (SetForegroundWindow),
  Alt+N, Ctrl+A, paste the full path (clipboard), Enter.
- Voice note: hover/right-click the bubble -> menu item "Save as" -> same dialog. Text: scripts/transcribe-voice.py.
- Pictures: invoke "Open picture" -> `powershell -STA -File wa-save-pics.ps1 -dst <folder> -start 1` (viewer "Save as..."
  then the viewer's "Next" button; stops when a picture equals the previous one).
- Screen check: System.Drawing CopyFromScreen (UIA and the picture use the same logical pixels, 1536x864 here).
- SEND A FILE TO THE OWNER'S OWN CHAT ONLY ("+92 336 4729667 (You)", "Message yourself"; owner asked, 1 Dec 2026):
  the webview process is the msedgewebview2 whose title ends "WhatsApp" (e.g. "(20) WhatsApp"); check the header
  "Contact info +92 336 4729667 (You)" and the box "Type a message to +92 336 4729667" exist FIRST (else stop);
  Clipboard.SetFileDropList(<full path>) in an -STA PowerShell, Show-Wa, a real mouse click in the message box
  (UIA SetFocus alone did not work), Ctrl+V -> preview with the file name and "Add a caption", then click the round
  green Send button (bottom right of the preview). Check: a button "<file> TXT • <size> <time>" in the chat.
  Never send to any other chat unless the owner names it.
