#!/bin/sh
# dsh-ondra 一键安装：把本目录作为 dsh plugin 加入指定 profile。
#
# 等价于：
#   dsh plugin --profile ${DSH_PROFILE:-desktop} add <本目录>
#
# 找不到 dsh CLI 时不会静默失败：会给出随包 node + app.asar CLI 的手动命令。
set -eu

PROFILE="${DSH_PROFILE:-desktop}"
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_ROOT="${DSH_APP_ROOT:-/Applications/DeepSeek Harness.app}"
BUNDLED_DSH="$APP_ROOT/Contents/Resources/runtime/cli/bin/dsh"

usage() {
    cat <<EOF
用法: sh install.sh [--profile <name>]
环境变量:
  DSH_PROFILE   目标 dsh profile（默认 desktop）
  DSH_APP_ROOT  随包 DeepSeek Harness.app 路径（默认 /Applications/DeepSeek Harness.app）
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --profile)
            shift
            if [ $# -eq 0 ]; then
                echo "缺少 --profile 参数值" >&2
                exit 1
            fi
            PROFILE="$1"
            ;;
        --profile=*)
            PROFILE="${1#--profile=}"
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            echo "未知参数: $1（使用 --help 查看用法）" >&2
            exit 1
            ;;
    esac
    shift
done

if command -v dsh >/dev/null 2>&1; then
    echo "使用 dsh CLI 安装 dsh-ondra 到 profile: $PROFILE"
    exec dsh plugin --profile "$PROFILE" add "$SCRIPT_DIR"
fi

if [ -x "$BUNDLED_DSH" ]; then
    echo "PATH 中未找到 dsh，改用随包启动器：$BUNDLED_DSH"
    exec "$BUNDLED_DSH" plugin --profile "$PROFILE" add "$SCRIPT_DIR"
fi

cat >&2 <<EOF
未检测到 dsh CLI：PATH 中没有 dsh，也没有找到随包启动器
  $BUNDLED_DSH

可改用 DeepSeek Harness 随包 node + app.asar CLI 安装：
  APP="$APP_ROOT"
  ELECTRON_RUN_AS_NODE=1 "\$APP/Contents/MacOS/DeepSeek Harness" --expose-internals \\
    "\$APP/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js" \\
    plugin --profile $PROFILE add "$SCRIPT_DIR"

或先安装 dsh CLI：
  npm install -g @deepseek-ai/dsh
然后重跑：sh "$0" --profile $PROFILE
EOF
exit 1
