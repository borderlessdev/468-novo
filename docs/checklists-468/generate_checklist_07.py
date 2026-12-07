#!/usr/bin/env python3
"""Gera Checklist 468 do dia 07/12 e sobe no Drive (468 - andre)."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from lxml import etree
from PIL import Image as PILImage

sys.path.insert(0, "/home/eduardo/workspaces/Borderless/556/scripts")
from docx_template_scrub import assert_no_template_leak, restore_template_media, scrub_docx

PROJECT = 468
PROJECT_FOLDER_ID = "11_XtfF72IVrnaibmlcDBOSYUauvfBAgR"
DEZEMBRO_ID = "1jHt7ohmX0pqZdtC6Ew24x_NspSCcIfu0"
TEMPLATE = Path("/home/eduardo/Downloads/433.docx")
OUT_DIR = Path(__file__).resolve().parent
SHOT_DIR = OUT_DIR / "screenshots" / "07"
URL = "https://app.promoverexperience.com.br"

HR_XML = (
    '<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">'
    '<w:pict><v:rect style="width:0;height:1.5pt" o:hr="t" o:hrstd="t" o:hralign="center" '
    'fillcolor="#A0A0A0" stroked="f"/></w:pict></w:r>'
)


def T(title, bullets, benefits):
    return {"title": title, "bullets": bullets, "benefits": benefits}


TOPICS = [
    T(
        "1. Convite de cliente na tela Clientes",
        [
            "A listagem de Clientes ganhou o botão Criar convite, no mesmo padrão da tela de Funcionários.",
            "O fluxo fica na própria página, sem redirecionar para outra área só para convidar.",
            "O botão aparece junto das ações principais da listagem.",
        ],
        [
            "Operador convida cliente sem sair do contexto.",
            "Fluxo alinhado ao de funcionários.",
            "Menos clique para iniciar o acesso do cliente.",
            "Tela de Clientes passa a cobrir o ciclo completo.",
        ],
    ),
    T(
        "2. Modal Criar convite com visita e WhatsApp",
        [
            "O modal pede visita vinculada, telefone ou WhatsApp e os dados do convite.",
            "O envio usa o papel client na criação do convite.",
            "Validação impede salvar sem visita quando o convite depende dela.",
        ],
        [
            "Cliente nasce ligado à visita certa.",
            "Contato para WhatsApp fica registrado.",
            "Erro de vínculo fica explícito antes do envio.",
            "Mesmo contrato de convite usado no restante do app.",
        ],
    ),
    T(
        "3. Componente AppSelect reutilizável",
        [
            "Foi criado o AppSelect para listas de opções repetidas no produto.",
            "Ele encapsula placeholder, valor vazio e mensagem quando não há itens.",
            "Páginas que montavam Select na mão passaram a usar o mesmo componente.",
        ],
        [
            "Um só comportamento de select no sistema.",
            "Menos código duplicado nas páginas.",
            "Troca futura de UX do select fica centralizada.",
            "Visual Vale preservado no controle.",
        ],
    ),
    T(
        "4. Mensagem quando o select está vazio",
        [
            "O Select base passou a mostrar texto claro quando não há opções.",
            "O AppSelect reaproveita essa mensagem em todas as telas migradas.",
            "O usuário deixa de ver um dropdown mudo sem itens.",
        ],
        [
            "Estado vazio fica legível.",
            "Operador entende que falta cadastrar a origem dos dados.",
            "Menos suporte por “select que não abre”.",
            "Padrão único em Clientes, pastas e demais formulários.",
        ],
    ),
    T(
        "5. Migração das telas para o AppSelect",
        [
            "Formulários e filtros que usavam Select isolado foram migrados para AppSelect.",
            "Inclui escolha de visita no convite de cliente e campos de status em pastas.",
            "Wrappers antigos que quebravam a contagem de itens vazios foram evitados.",
        ],
        [
            "Comportamento igual em cada tela.",
            "Convite e pastas falam a mesma língua de UI.",
            "Menos regressão visual entre módulos.",
            "Base pronta para novos selects.",
        ],
    ),
    T(
        "6. Status da pasta com texto de ajuda",
        [
            "O campo Status da pasta/organização usa AppSelect.",
            "Texto de ajuda explica o significado sem travessão longo na cópia.",
            "A troca de status permanece no fluxo já conhecido da pasta.",
        ],
        [
            "Operador entende o status sem sair da tela.",
            "Cópia mais limpa em português.",
            "Select vazio e preenchido com a mesma peça.",
            "Detalhe visível no print da pasta VALE.",
        ],
    ),
    T(
        "7. Polimento de UX sem mudar a jornada",
        [
            "Toasts e textos de confirmação perderam travessão longo onde atrapalhava a leitura.",
            "Exclusão mostra loading e nome do item com mais clareza.",
            "O visual Vale (cores e tipografia) foi mantido; só pontos reais de atrito foram ajustados.",
        ],
        [
            "Cliente continua no mesmo caminho de uso.",
            "Feedback de ação fica mais claro.",
            "Identidade visual preservada.",
            "Entrega focada em uso, não em redesign.",
        ],
    ),
]


def get_token() -> str:
    out = subprocess.check_output(
        [
            "gdbus",
            "call",
            "--session",
            "--dest",
            "org.gnome.OnlineAccounts",
            "--object-path",
            "/org/gnome/OnlineAccounts/Accounts/account_1786639014_0",
            "--method",
            "org.gnome.OnlineAccounts.OAuth2Based.GetAccessToken",
        ],
        text=True,
    )
    match = re.search(r"'(ya29\.[^']+)'", out)
    if not match:
        raise RuntimeError("Token OAuth não obtido")
    return match.group(1)


def drive_request(method, url, token, data=None, headers=None):
    h = {"Authorization": f"Bearer {token}"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    with urllib.request.urlopen(req) as resp:
        body = resp.read()
        return json.loads(body) if body else {}


def drive_list(parent_id, token):
    query = f"'{parent_id}' in parents and trashed=false"
    url = "https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode(
        {"q": query, "fields": "files(id,name,mimeType)", "pageSize": 200}
    )
    return drive_request("GET", url, token).get("files", [])


def drive_find(parent_id, name, token):
    for item in drive_list(parent_id, token):
        if item["name"].lower() == name.lower():
            return item["id"]
    return None


def drive_ensure_folder(parent_id, name, token):
    existing = drive_find(parent_id, name, token)
    if existing:
        return existing
    return drive_request(
        "POST",
        "https://www.googleapis.com/drive/v3/files",
        token,
        data=json.dumps(
            {
                "name": name,
                "mimeType": "application/vnd.google-apps.folder",
                "parents": [parent_id],
            }
        ).encode(),
        headers={"Content-Type": "application/json"},
    )["id"]


def drive_trash_named(parent_id, names, token):
    for item in drive_list(parent_id, token):
        if item["name"] in names:
            drive_request(
                "PATCH",
                f"https://www.googleapis.com/drive/v3/files/{item['id']}",
                token,
                data=json.dumps({"trashed": True}).encode(),
                headers={"Content-Type": "application/json"},
            )


def drive_upload(parent_id, local_path: Path, drive_name: str, token: str):
    boundary = "borderless_upload_boundary"
    meta = json.dumps({"name": drive_name, "parents": [parent_id]})
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    body = (
        f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n"
        f"--{boundary}\r\nContent-Type: {mime}\r\n\r\n"
    ).encode() + local_path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    return drive_request(
        "POST",
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
        token,
        data=body,
        headers={"Content-Type": f"multipart/related; boundary={boundary}"},
    )


def clear_runs(paragraph):
    for child in list(paragraph._p):
        if child.tag == qn("w:r"):
            paragraph._p.remove(child)


def add_run(paragraph, text, *, bold=False, size_pt=13):
    run = paragraph.add_run(text)
    run.bold = bold
    run.font.size = Pt(size_pt)
    return run


def add_hr_run(paragraph):
    paragraph._p.append(etree.fromstring(HR_XML))


def add_br(run):
    run._r.append(OxmlElement("w:br"))


def add_page_break_before(paragraph):
    run = OxmlElement("w:r")
    br = OxmlElement("w:br")
    br.set(qn("w:type"), "page")
    run.append(br)
    ppr = paragraph._p.find(qn("w:pPr"))
    if ppr is not None:
        ppr.addnext(run)
    else:
        paragraph._p.insert(0, run)


def count_body_drawings(path: Path) -> int:
    with zipfile.ZipFile(path) as zipped:
        xml = zipped.read("word/document.xml")
    root = etree.fromstring(xml)
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    return len(root.xpath(".//w:drawing", namespaces=ns))


def assert_center(doc: Document):
    centered = WD_ALIGN_PARAGRAPH.CENTER
    title_ok = False
    for paragraph in doc.paragraphs:
        text = (paragraph.text or "").strip()
        has = bool(
            paragraph._element.findall(
                ".//{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}inline"
            )
        )
        if text.startswith("Checklist"):
            assert paragraph.alignment == centered
            title_ok = True
        if re.match(r"^Imagem \d", text) or has:
            assert paragraph.alignment == centered, text[:80]
    assert title_ok


def clean(path: Path):
    scrub_docx(path)
    restore_template_media(path, TEMPLATE)
    scrub_docx(path)
    assert_no_template_leak(path)


def build() -> Path:
    assert len(TOPICS) >= 7
    out = OUT_DIR / "Checklist-468-Dezembro-07.docx"
    shutil.copy(TEMPLATE, out)
    doc = Document(str(out))
    paragraphs = list(doc.paragraphs)
    header = paragraphs[0]
    clear_runs(header)
    header.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = add_run(header, "Checklist", bold=True, size_pt=22)
    add_br(run)
    add_hr_run(header)
    for line in [
        f"URL: {URL}",
        "Projeto: 468 - André",
        "Acesso demo: operador@promover.experience · Demo@123456",
        "Equipe: equipe@promover.experience · Demo@123456",
        "Cliente: cliente@promover.experience · Demo@123456",
        "Elaboração: 07/12/2026",
    ]:
        run = add_run(header, line, size_pt=11)
        add_br(run)
    add_hr_run(header)
    for paragraph in paragraphs[1:]:
        paragraph._element.getparent().remove(paragraph._element)

    for topic in TOPICS:
        title = doc.add_paragraph()
        add_run(title, topic["title"], bold=True, size_pt=15)
        for bullet in topic["bullets"]:
            line = doc.add_paragraph()
            add_run(line, f"🔹 {bullet}", size_pt=13)
        benefits = doc.add_paragraph()
        add_run(benefits, "Benefícios:", bold=True, size_pt=13)
        for benefit in topic["benefits"]:
            line = doc.add_paragraph()
            add_run(line, f"• {benefit}", size_pt=13)
        rule = doc.add_paragraph()
        add_hr_run(rule)

    images = doc.add_paragraph()
    add_page_break_before(images)
    add_run(images, "Imagens", bold=True, size_pt=15)
    labels = json.loads((SHOT_DIR / "labels.json").read_text(encoding="utf-8"))
    files = sorted(SHOT_DIR.glob("*.png"))
    assert len(files) == 4, files
    for index, image in enumerate(files, start=1):
        raw = labels.get(image.stem, f"Imagem {index}")
        if raw.startswith("Imagem"):
            label = raw
        else:
            label = f"Imagem {index} — {raw.replace('Detalhe — ', '')}"
        caption = doc.add_paragraph()
        caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
        add_run(caption, label, size_pt=13)
        holder = doc.add_paragraph()
        holder.alignment = WD_ALIGN_PARAGRAPH.CENTER
        w, h = PILImage.open(image).size
        narrow = (h / max(w, 1)) > 2.5
        width = Cm(4.5) if narrow else Cm(15.5)
        holder.add_run().add_picture(str(image), width=width)

    doc.save(str(out))
    clean(out)
    reopened = Document(str(out))
    numbered = [p for p in reopened.paragraphs if re.match(r"^\d+\.\s+", (p.text or "").strip())]
    assert len(numbered) >= 7, len(numbered)
    assert count_body_drawings(out) == 4
    assert_center(reopened)
    return out


def main():
    path = build()
    print("LOCAL", path)
    token = get_token()
    day_id = drive_ensure_folder(DEZEMBRO_ID, "7", token)
    drive_trash_named(day_id, ["Checklist_468", "Checklist 468"], token)
    uploaded = drive_upload(day_id, path, "Checklist_468", token)
    print("DRIVE", uploaded.get("id"), uploaded.get("name"))
    print("PATH 468 - andre / 2026 / 8-dezembro / 7 / Checklist_468")
    print("TOPICS", len(TOPICS), "IMAGES", 4)


if __name__ == "__main__":
    main()
