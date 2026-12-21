"""工作流版本快照工具。

用法：
  python scripts/workflow_snapshot.py init "基线说明" --version 1.0.0
  python scripts/workflow_snapshot.py patch|minor|major "本次改动说明"

作用：
  1. 校验 dify/workflow.yml（YAML 可解析、节点深度不超过 Dify 的 50 层限制）
  2. 以 dify/app-meta.yaml 为模板，生成 dify/dist/FootballCoin-v<版本>.ifpkg
  3. 更新 dify/workflow-versions.json（版本、日期、commit、文件 sha256）
  4. 打印提交与打 tag 的命令；加 --commit 可自动提交并打 tag
"""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import zipfile
from datetime import date

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKFLOW = os.path.join(ROOT, "dify", "workflow.yml")
APP_META = os.path.join(ROOT, "dify", "app-meta.yaml")
VERSIONS = os.path.join(ROOT, "dify", "workflow-versions.json")
DIST = os.path.join(ROOT, "dify", "dist")
MAX_DEPTH = 50


def fail(message):
    print(f"✗ {message}")
    sys.exit(1)


def load_workflow():
    try:
        with open(WORKFLOW, encoding="utf-8") as f:
            data = yaml.safe_load(f)
    except yaml.YAMLError as error:
        fail(f"workflow.yml 不是合法 YAML：{error}")
    workflow = data.get("workflow") or {}
    graph = workflow.get("graph") or {}
    nodes = graph.get("nodes") or []
    edges = graph.get("edges") or []
    if not nodes:
        fail("workflow.yml 里没有节点")
    return data, nodes, edges


def max_depth(nodes, edges):
    depth = {}
    outgoing = {}
    for edge in edges:
        outgoing.setdefault(edge.get("source"), []).append(edge.get("target"))

    def walk(node_id, level, seen):
        if node_id in seen:
            return
        depth[node_id] = max(depth.get(node_id, 0), level)
        for target in outgoing.get(node_id, []):
            walk(target, level + 1, seen | {node_id})

    walk("start", 1, frozenset())
    return max(depth.values()) if depth else 0


def bump(version, part):
    major, minor, patch = (int(x) for x in version.split("."))
    if part == "major":
        return f"{major + 1}.0.0"
    if part == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def git(*args):
    return subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8"
    )


def load_versions():
    if not os.path.exists(VERSIONS):
        return {"schemaVersion": 1, "current": "", "versions": []}
    with open(VERSIONS, encoding="utf-8") as f:
        return json.load(f)


def build_package(version, workflow):
    with open(APP_META, encoding="utf-8") as f:
        app = yaml.safe_load(f)
    app["workflow"] = workflow
    raw = yaml.safe_dump(app, allow_unicode=True, sort_keys=False, width=100000).encode("utf-8")
    manifest = {
        "apps": [{"path": "app.yaml", "sha256": hashlib.sha256(raw).hexdigest(), "size": len(raw)}],
        "format": "dify.app",
        "format_version": 1,
        "version": "0.7.0",
    }
    mraw = yaml.safe_dump(manifest, allow_unicode=True, sort_keys=False).encode("utf-8")
    os.makedirs(DIST, exist_ok=True)
    name = f"FootballCoin-v{version}.ifpkg"
    target = os.path.join(DIST, name)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("app.yaml", raw)
        z.writestr("manifest.yaml", mraw)
    return name, len(raw)


def main():
    parser = argparse.ArgumentParser(description="工作流版本快照")
    parser.add_argument("part", choices=["init", "patch", "minor", "major"])
    parser.add_argument("summary", help="本次改动说明")
    parser.add_argument("--version", dest="init_version", help="初始化版本号，如 1.0.0")
    parser.add_argument("--commit", action="store_true", help="自动提交并打 tag")
    args = parser.parse_args()

    data, nodes, edges = load_workflow()
    depth = max_depth(nodes, edges)
    if depth > MAX_DEPTH:
        fail(f"最长链路 {depth} 层，超过 Dify 的 {MAX_DEPTH} 层限制")
    print(f"· 工作流校验通过：{len(nodes)} 个节点，最长链路 {depth} 层")

    versions = load_versions()
    if args.part == "init":
        if not args.init_version:
            fail("init 需要 --init 指定版本号")
        version = args.init_version
        if any(item["version"] == version for item in versions["versions"]):
            fail(f"版本 {version} 已存在")
    else:
        if not versions.get("current"):
            fail("还没有初始版本，请先用 --init 1.0.0 初始化")
        version = bump(versions["current"], args.part)

    with open(WORKFLOW, "rb") as f:
        digest = hashlib.sha256(f.read()).hexdigest()

    ifpkg, size = build_package(version, data["workflow"])
    commit = git("rev-parse", "--short", "HEAD").stdout.strip()

    versions["current"] = version
    versions["versions"].append(
        {
            "version": version,
            "date": date.today().isoformat(),
            "summary": args.summary,
            "commit": commit,
            "workflowSha256": digest,
            "ifpkg": ifpkg,
        }
    )
    with open(VERSIONS, "w", encoding="utf-8") as f:
        json.dump(versions, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"✓ 版本 {version}：{args.summary}")
    print(f"· 安装包：dify/dist/{ifpkg}（{size} 字节）")
    print("· 版本清单：dify/workflow-versions.json")

    if args.commit:
        git("add", "dify/workflow.yml", "dify/workflow-versions.json", "dify/app-meta.yaml")
        result = git("commit", "-m", f"wf: 发布 v{version} {args.summary}")
        if result.returncode != 0:
            fail(f"提交失败：{result.stderr.strip()}")
        tag = f"wf-v{version}"
        result = git("tag", tag)
        if result.returncode != 0:
            fail(f"打 tag 失败：{result.stderr.strip()}")
        print(f"✓ 已提交并打 tag {tag}，推送：git push origin main --tags")
    else:
        print("下一步：")
        print(f"  git add dify/workflow.yml dify/workflow-versions.json dify/app-meta.yaml")
        print(f'  git commit -m "wf: 发布 v{version} {args.summary}"')
        print(f"  git tag wf-v{version} && git push origin main --tags")


if __name__ == "__main__":
    main()
