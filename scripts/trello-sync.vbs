' Runs the Trello sync hidden (no window). Started every 30 minutes by Windows Task Scheduler ("Trello sync").
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\sqsp-builder"
sh.Run """C:\Program Files\nodejs\node.exe"" scripts\trello-sync.mjs", 0, False
