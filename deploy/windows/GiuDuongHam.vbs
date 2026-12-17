' Giu Cloudflare Tunnel cua Ke toan ATA luon chay. Neu cloudflared thoat (vd. may vua bat
' len ma chua co mang, hoac mat mang) thi 30 giay sau tu chay lai, lap mai mai.
' Duoc ChayNen.vbs goi; chi mot ban chay tai mot thoi diem. Khong can quyen Admin.
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
root = fs.GetParentFolderName(fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName)))
sh.CurrentDirectory = root

' Chi mot ban chay: giu file khoa data\giuduongham.lock mo suot thoi gian chay.
' Ban thu hai khong mo duoc file nay thi thoat. Windows tu nha khoa khi tien trinh ket thuc.
On Error Resume Next
Set khoa = fs.OpenTextFile(root & "\data\giuduongham.lock", 2, True)
If Err.Number <> 0 Then WScript.Quit
On Error GoTo 0

exe = root & "\tools\cloudflared.exe"
tok = root & "\data\tunnel-token.txt"

' Tunnel cua Ke toan dang chay? (nhan dien qua "localhost:3000"; App Quan ly dung chung exe nhung cong 3100)
Function DangChay()
  DangChay = False
  For Each p In wmi.ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name='cloudflared.exe'")
    If Not IsNull(p.CommandLine) Then
      If InStr(1, p.CommandLine, "localhost:3000", 1) > 0 Then DangChay = True
    End If
  Next
End Function

Do
  If fs.FileExists(exe) And fs.FileExists(tok) And Not DangChay() Then
    Set f = fs.OpenTextFile(tok)
    t = Trim(Replace(Replace(f.ReadAll, vbCr, ""), vbLf, ""))
    f.Close
    ' Chay va cho toi khi cloudflared thoat, roi vong lap se chay lai sau 30 giay
    If Len(t) > 20 Then sh.Run "cmd /c """"" & exe & """ tunnel --no-autoupdate run --url http://localhost:3000 --token " & t & " >> data\tunnel.log 2>&1""", 0, True
  End If
  WScript.Sleep 30000
Loop
