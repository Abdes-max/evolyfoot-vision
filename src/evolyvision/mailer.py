"""E-mails du compte (confirmation d'adresse, mot de passe oublié), par le même relais SMTP qu'EvolyFoot : Brevo."""

import logging
import os
import smtplib
import ssl
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage
from html import escape

from .langue import translate

log = logging.getLogger(__name__)
Mail = tuple[str, str, str]  # objet, texte, html


class Mailer:
    """`url` : adresse publique du site, pour les liens. Elle ne vient jamais de la requête, qu'un visiteur peut falsifier."""

    def __init__(self, url: str, deliver: Callable[[EmailMessage], None], sender: str):
        self.url, self._deliver, self._sender = url.rstrip("/"), deliver, sender
        self._worker = ThreadPoolExecutor(max_workers=1)

    def send(self, to: str, mail: Mail) -> None:
        """En arrière-plan : ni la durée ni l'échec d'un envoi ne changent la réponse donnée au visiteur."""
        self._worker.submit(self._send, to, mail)

    def _send(self, to: str, mail: Mail) -> None:
        try:
            subject, text, html = mail
            message = EmailMessage()
            message["From"], message["To"], message["Subject"] = self._sender, to, subject
            message.set_content(text)
            message.add_alternative(html, subtype="html")
            self._deliver(message)
        except Exception as error:  # sans l'adresse ni le lien dans le journal
            log.error("E-mail non envoyé : %s", type(error).__name__)

    def confirmation(self, token: str, language: str = "fr") -> Mail:
        return _render(language, "Confirme ton adresse e-mail", "Confirme ton adresse e-mail pour finaliser ton compte EvolyFoot Vision. "
                       "Ce lien est valable 48 heures.", "Confirmer mon e-mail", f"{self.url}/#/confirmer/{token}")

    def password_reset(self, token: str, language: str = "fr") -> Mail:
        return _render(language, "Réinitialise ton mot de passe", "Tu as demandé à changer ton mot de passe EvolyFoot Vision. "
                       "Ce lien est valable 1 heure et ne sert qu'une fois.", "Choisir un nouveau mot de passe",
                       f"{self.url}/#/nouveau-mot-de-passe/{token}",
                       "Si tu n'es pas à l'origine de cette demande, ignore cet e-mail : ton mot de passe ne change pas.")


def mailer_from_env() -> Mailer | None:
    """Rien sans relais configuré : l'application propose alors de s'adresser à l'administrateur."""
    host, user, password = (os.environ.get(name) or "" for name in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"))
    if not host:
        return None
    port = int(os.environ.get("SMTP_PORT") or 587)

    def deliver(message: EmailMessage) -> None:
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=20, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=20)
        with server:
            if port != 465:
                server.starttls(context=context)  # échoue plutôt que d'envoyer en clair
            if user:
                server.login(user, password)
            server.send_message(message)

    return Mailer(os.environ.get("EVOLYVISION_URL") or "https://vision.evolyfoot.com", deliver,
                  os.environ.get("SMTP_FROM") or "EvolyFoot Vision <no-reply@evolyfoot.com>")


def _render(language: str, title: str, message: str, action: str, link: str, note: str = "") -> Mail:
    """HTML d'e-mail simple : tableaux et styles en ligne, comme les e-mails d'EvolyFoot."""
    title, message, action = (translate(part, language) for part in (title, message, action))
    note = note and translate(note, language)
    help_text = translate("Si le bouton ne fonctionne pas, copie ce lien dans ton navigateur :", language)
    small = 'style="font-size:12px;line-height:1.6;color:#b7abcf;margin:20px 0 0;"'
    html = f"""<!doctype html>
<html lang="{language}">
  <body style="margin:0;padding:32px 16px;background:#0b0418;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#160c2a;border:1px solid #38295a;border-radius:16px;">
      <tr>
        <td style="padding:32px 28px;color:#ffffff;">
          <strong style="font-size:18px;">EvolyFoot <span style="color:#ff70b8;">Vision</span></strong>
          <h1 style="font-size:20px;margin:24px 0 12px;">{escape(title)}</h1>
          <p style="font-size:14px;line-height:1.6;color:#b7abcf;margin:0 0 24px;">{escape(message)}</p>
          <a href="{escape(link)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#d9127a;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;">{escape(action)}</a>
          <p {small}>{escape(help_text)} <span style="word-break:break-all;">{escape(link)}</span></p>
          {f"<p {small}>{escape(note)}</p>" if note else ""}
        </td>
      </tr>
    </table>
  </body>
</html>"""
    text = "\n\n".join(part for part in (translate("Bonjour,", language), message, link, note) if part)
    return f"{title} - EvolyFoot Vision", text, html
