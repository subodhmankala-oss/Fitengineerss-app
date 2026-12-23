import { useState } from 'react';
import { openWhatsapp, toWhatsappNumber } from '../utils/whatsappNudge';
import { isPlanId, planLinkMessage, planLinkUrl } from '../utils/planLink';
import { publicOrigin } from '../native/platform.js';
import './PlanLinkButtons.css';

/** Coach's Share plan sheet: send one client the link to their own plan. */
export default function PlanLinkButtons({ client, planId, planName }) {
  const [note, setNote] = useState('');
  const name = client.userName || 'your client';
  if (!isPlanId(planId)) {
    return <p className="plb-note">{name}: this plan isn’t saved online yet, so it has no link. Save it again first.</p>;
  }
  const url = planLinkUrl(planId, publicOrigin());
  const text = planLinkMessage({ clientName: client.userName, planName, url });
  const phone = toWhatsappNumber(client.phone);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Copied. Paste it in any chat.');
    } catch {
      setNote(url);
    }
  };
  return (
    <div className="plb">
      <div className="plb-row">
        <button type="button" className="plb-wa" onClick={() => openWhatsapp(phone, text)}>Send to {name} on WhatsApp</button>
        <button type="button" className="plb-copy" onClick={copy} aria-label={`Copy link for ${name}`}>Copy link</button>
      </div>
      {!phone && <p className="plb-note">No phone number saved. WhatsApp will ask who to send it to.</p>}
      {note && <p className="plb-note" role="status">{note}</p>}
    </div>
  );
}
