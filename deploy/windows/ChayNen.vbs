' Chay ngam phan mem Ke toan ATA (va Cloudflare Tunnel neu da cau hinh). Khong can quyen Admin.
' Dat loi tat file nay vao thu muc Startup de tu chay khi dang nhap Windows.
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
root = fs.GetParentFolderName(fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName)))
sh.CurrentDirectory = root
If Not fs.FolderExists(root & "\data") Then fs.CreateFolder(root & "\data")

' 1) May chu phan mem (cong 3000)
If sh.Run("cmd /c netstat -ano | findstr /r /c:"":3000 .*LISTENING"" >nul", 0, True) <> 0 Then
  sh.Run "cmd /c set TRUST_PROXY=1&& node --no-warnings server.js >> data\server.log 2>&1", 0, False
End If

' 2) Duong ham Cloudflare (can tools\cloudflared.exe va data\tunnel-token.txt)
exe = root & "\tools\cloudflared.exe"
tok = root & "\data\tunnel-token.txt"
If fs.FileExists(exe) And fs.FileExists(tok) Then
  If sh.Run("cmd /c tasklist /fi ""imagename eq cloudflared.exe"" | find /i ""cloudflared.exe"" >nul", 0, True) <> 0 Then
    t = Trim(Replace(Replace(fs.OpenTextFile(tok).ReadAll, vbCr, ""), vbLf, ""))
    If Len(t) > 20 Then sh.Run "cmd /c """"" & exe & """ tunnel --no-autoupdate run --url http://localhost:3000 --token " & t & " >> data\tunnel.log 2>&1""", 0, False
  End If
End If
