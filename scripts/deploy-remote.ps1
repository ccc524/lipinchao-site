param(
  [string]$ServerHost = "ubuntu@43.139.68.54",
  [string]$SshKey = "E:\ccrobot\ccrobot.pem",
  [switch]$Rollback
)

$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

if ($Rollback) {
  Write-Host "[deploy] 正在触发云端秒级回滚..." -ForegroundColor Cyan
  ssh -i $SshKey $ServerHost "bash /opt/lipinchao-site/deploy.sh --rollback"
  exit $LASTEXITCODE
}

$dirty = git status --porcelain
if ($dirty) {
  Write-Host "[deploy] 检测到未提交的本地修改，请先 git add & git commit 后再发布：" -ForegroundColor Yellow
  git status -sb
  exit 1
}

Write-Host "[deploy] 1/2 推送最新提交到 GitHub 远程仓库 (origin/master)..." -ForegroundColor Cyan
git push origin master
if ($LASTEXITCODE -ne 0) { throw "git push 失败" }

Write-Host "[deploy] 2/2 触发云服务器从 GitHub 拉取并原子发布..." -ForegroundColor Cyan
ssh -i $SshKey $ServerHost "bash /opt/lipinchao-site/deploy.sh"
if ($LASTEXITCODE -ne 0) { throw "云服务器发布失败" }

Write-Host "[deploy] 全部完成！线上地址: https://soulmaker.cc/me/" -ForegroundColor Green
