#!/usr/bin/env python3

"""内容侧构建入口（由 Vite 插件在 buildStart 调用）。

构建以 `vite build` 为唯一入口：Vite 插件先跑这里生成内容，
再由 Vite 编译前端，最后在 closeBundle 里压缩产物并建搜索索引。
Python 只负责内容：Markdown / Frontmatter、RSS、sitemap、JSON、
更新日志分片、友链取色、模板占位符与静态资源同步。

也可以单独调用（只生成内容侧产物，不含前端与后处理）：
    python build/python/main.py
    python build/python/main.py --clean
    python build/python/main.py --ci
"""

import argparse
import os
import sys
from datetime import datetime

from builder.common import configure_console, env_flag, log_error, log_info, set_ci_mode
from builder.config import BuildConfig, log_config
from builder.engine import BuildEngine
from builder.generators.aggregated import AggregatedGenerator
from builder.generators.friend_colors import FriendColorsGenerator


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="build/python/main.py",
        description="网站统一构建系统",
        formatter_class=argparse.RawTextHelpFormatter,
    )
    parser.add_argument("--force", action="store_true",
                        help="强制重新生成所有输出")
    parser.add_argument("--force-colors", action="store_true",
                        help="强制重新生成友链主题色（会重新抓取头像）")
    parser.add_argument("--targets", nargs="+", metavar="NAME",
                        help="只运行指定生成器（如 aggregated、friend_colors）")
    parser.add_argument("--no-parallel", action="store_true",
                        help="禁用并行执行")
    parser.add_argument("--workers", type=int, default=0,
                        help="并行线程数（默认自动：CI=4，本地为 CPU 数量且不超过 8）")
    parser.add_argument("--dry-run", action="store_true",
                        help="只打印执行计划，不实际生成")
    parser.add_argument("--clean", action="store_true",
                        help="构建前清空 dist 目录（推荐发布前使用）")
    parser.add_argument("--offline", action="store_true",
                        help="离线模式：跳过所有网络请求（如友链头像抓取）")
    parser.add_argument("--no-strict", action="store_true",
                        help="宽容模式：前端编译失败仍继续构建（默认失败即中止）")
    parser.add_argument("--ci", action="store_true",
                        help="CI 模式：纯文本日志 + 严格模式，等价于 CI=true")
    parser.add_argument("--list", action="store_true",
                        help="列出可用生成器并退出")
    return parser


def make_config(args) -> BuildConfig:
    if args.ci:
        os.environ.setdefault("CI", "true")
        set_ci_mode(True)

    config = BuildConfig.from_env(
        force=args.force,
        clean=args.clean,
        offline=args.offline,
        strict=not args.no_strict,
        parallel=not args.no_parallel,
        max_workers=args.workers or None,
        dry_run=args.dry_run,
    )
    if args.force_colors:
        config.force_overrides[FriendColorsGenerator.name] = True
    if args.ci:
        config.ci = True
    return config


def create_engine(config: BuildConfig) -> BuildEngine:
    engine = BuildEngine(config)
    engine.register(FriendColorsGenerator())
    engine.register(AggregatedGenerator())
    return engine


def main(argv=None) -> int:
    configure_console()
    args = build_parser().parse_args(argv)

    started = datetime.now()
    print("=" * 60)
    print(f"构建系统启动  {started.strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 60)

    config = make_config(args)
    if args.offline or env_flag("SKIP_NETWORK"):
        config.offline = True
    log_config(config)

    engine = create_engine(config)

    if args.list:
        names = [g.name for g in engine.generators.values()]
        log_info(f"可用生成器: {', '.join(names)}")
        return 0

    try:
        report = engine.run_report(config=config, target_names=args.targets)
    except RuntimeError as e:
        # 输入加载失败（如文章解析失败且处于严格模式）：
        # 干净地报错并以非 0 退出，避免 traceback 淹没日志
        log_error(f"构建失败：{e}")
        return 1

    if not report.results:
        log_error("没有执行任何生成器")
        return 1

    elapsed = (datetime.now() - started).total_seconds()
    log_info(f"结束，墙钟耗时 {elapsed:.2f}s")

    if not report.ok:
        log_error("构建失败：存在生成失败的环节，产物可能不完整")
        return 1
    log_info("构建成功")
    return 0


if __name__ == "__main__":
    sys.exit(main())
