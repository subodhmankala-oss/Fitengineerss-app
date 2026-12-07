import { createPortal } from 'react-dom';
import { CloseIcon, LockIcon } from './MealCheckParts';
import { ProteinBar } from './MealChatParts';
import { TeamLogo } from './TeamChatSheet';
import './MealCheckSheet.css';

// Profile → Chats & meals, for a client WITH a coach: two conversations,
// one line each (mockup "meal-team-one-entry", option 2). They stay apart
// because they go to different people — the coach must not read what the
// client tells the team, and the team chat is kept while the meal chat
// clears at 12 AM.
export default function MealChatsList({ coachName, coachUnread = 0, coachLast, teamUnread = false, eaten, target, onOpenCoach, onOpenTeam, onClose }) {
  const name = (coachName || 'Your coach').trim();
  return createPortal(
    <div className="mc-backdrop" onClick={onClose}>
      <div className="mc-sheet" role="dialog" aria-modal="true" aria-labelledby="mchl-title" onClick={e => e.stopPropagation()}>
        <div className="mc-grip" />
        <div className="mc-head">
          <div className="mc-head-text"><h3 id="mchl-title" className="mc-title">Chats &amp; meals</h3></div>
          <button type="button" className="mc-close" onClick={onClose} aria-label="Close"><CloseIcon /></button>
        </div>
        <div className="mch-list">
          <button type="button" className="mch-conv" onClick={onOpenCoach}>
            <span className="mch-av">{name.charAt(0).toUpperCase()}</span>
            <span className="mch-conv-text">
              <b>{name} <small>Coach · meals</small></b>
              <span className={coachUnread ? 'unread' : ''}>{coachLast || 'Send a meal or ask about food'}</span>
              <span className="mch-conv-bar"><ProteinBar eaten={eaten} target={target} slim />{eaten} / {target} g</span>
            </span>
            {coachUnread > 0 && <span className="mch-count">{coachUnread}</span>}
          </button>
          <button type="button" className="mch-conv" onClick={onOpenTeam}>
            <TeamLogo size={46} />
            <span className="mch-conv-text">
              <b>Fitengineers team <small className="team">Support</small></b>
              <span className={teamUnread ? 'unread' : ''}>{teamUnread ? 'New reply from the team' : 'Questions about the app or your plan'}</span>
            </span>
            {teamUnread && <span className="mch-count">1</span>}
          </button>
        </div>
        <p className="mch-list-foot"><LockIcon /> Meal photos are never saved. The coach chat clears at 12 AM; team messages are kept.</p>
      </div>
    </div>,
    document.body
  );
}
