import React, { useEffect, useRef } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { playSound } from '../utils/soundEngine';

const ChatAssistant = ({
  open,
  onToggle,
  messages,
  input,
  onInputChange,
  onSend,
  vehicleName,
}) => {
  const chatEl = useRef(null);

  useEffect(() => {
    if (chatEl.current) {
      chatEl.current.scrollTop = chatEl.current.scrollHeight;
    }
  }, [messages]);

  if (!open) {
    return (
      <button
        className="chat-fab"
        onClick={() => {
          playSound('click');
          onToggle(true);
        }}
        aria-label="Open AI Chat"
      >
        <MessageCircle size={20} color="white" />
      </button>
    );
  }

  return (
    <div className="chat-panel">
      <div className="chat-hdr">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageCircle size={16} color="var(--indigo)" />
          <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>
            Vahan_AIQ Assistant
          </span>
        </div>
        <button
          onClick={() => {
            playSound('click');
            onToggle(false);
          }}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--muted)',
            padding: 2,
          }}
          aria-label="Close AI Chat"
        >
          <X size={16} />
        </button>
      </div>
      <div className="chat-body" ref={chatEl}>
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '30px 16px', color: 'var(--muted)' }}>
            <MessageCircle
              size={36}
              style={{ margin: '0 auto 10px', display: 'block', opacity: 0.25 }}
            />
            <div style={{ fontWeight: 600, marginBottom: 5, color: 'var(--muted2)' }}>
              How can I help?
            </div>
            <div style={{ fontSize: '0.8rem', lineHeight: 1.6 }}>
              Ask about battery health, ML models, SOS crash detection, or maintenance for your {vehicleName}.
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <div key={i} className={`chat-bubble ${m.r}`}>
              {m.c}
            </div>
          ))
        )}
      </div>
      <div className="chat-foot">
        <input
          className="chat-inp"
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSend()}
          placeholder={`Ask about ${vehicleName}…`}
        />
        <button className="chat-send-btn" onClick={onSend} aria-label="Send message">
          <Send size={15} />
        </button>
      </div>
    </div>
  );
};

export default ChatAssistant;
