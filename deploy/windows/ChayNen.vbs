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

' 2) Duong ham Cloudflare (can tools\cloudflared.exe va data\tunnel-token.txt).
'    GiuDuongHam.vbs chay ngam, tu chay lai tunnel sau 30 giay neu no thoat (vd. chua co mang luc bat may).
If fs.FileExists(root & "\tools\cloudflared.exe") And fs.FileExists(root & "\data\tunnel-token.txt") Then
  sh.Run "wscript """ & root & "\deploy\windows\GiuDuongHam.vbs""", 0, False
End If
