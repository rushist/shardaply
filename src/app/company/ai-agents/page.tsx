'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Bot,
  User,
  TrendingUp,
  Boxes,
  Users,
  DollarSign,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  time: string;
  dataCard?: any;
}

export default function AiAgentsPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      sender: 'ai',
      text: 'Hello! I am your Plywood & Hardware ERP Assistant. Ask me anything about your stock levels, sales turnover, customer balances, or GST liability.',
      time: '12:00 PM',
    },
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);

  const handleSend = async (queryText?: string) => {
    const q = (queryText || input).trim();
    if (!q) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: q,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) setInput('');
    setThinking(true);

    try {
      // Query dashboard and reports dynamically
      const [dashRes, itemsRes] = await Promise.all([
        fetch('/api/dashboard'),
        fetch('/api/items'),
      ]);

      const dashData = dashRes.ok ? await dashRes.json() : null;
      const itemsData = itemsRes.ok ? await itemsRes.json() : [];

      let reply = '';
      let card = null;

      const lower = q.toLowerCase();

      if (lower.includes('sale') || lower.includes('revenue')) {
        reply = `Your total taxable sales revenue is ₹${(dashData?.sales || 0).toLocaleString('en-IN')}, with current customer receivables standing at ₹${(dashData?.receivables || 0).toLocaleString('en-IN')}.`;
        card = {
          title: 'Sales Summary',
          value: `₹${(dashData?.sales || 0).toLocaleString('en-IN')}`,
          subtitle: `Receivables: ₹${(dashData?.receivables || 0).toLocaleString('en-IN')}`,
        };
      } else if (lower.includes('stock') || lower.includes('inventory') || lower.includes('item')) {
        const lowItems = itemsData.filter(
          (it: any) => (it.openingStockQty || 0) <= (it.reorderLevel || 0) && it.reorderLevel > 0
        );
        reply = `You currently have ${itemsData.length} items cataloged in your master. ${
          lowItems.length > 0
            ? `⚠️ ${lowItems.length} items are currently at or below their reorder level.`
            : 'All registered stock levels are sufficient.'
        }`;
        card = {
          title: 'Inventory Status',
          value: `${itemsData.length} Items`,
          subtitle: `${lowItems.length} low stock alerts`,
        };
      } else if (lower.includes('customer') || lower.includes('due') || lower.includes('receive')) {
        reply = `Total outstanding dues from customers equal ₹${(dashData?.receivables || 0).toLocaleString('en-IN')}.`;
        card = {
          title: 'Outstanding Receivables',
          value: `₹${(dashData?.receivables || 0).toLocaleString('en-IN')}`,
          subtitle: 'Active debtor accounts',
        };
      } else if (lower.includes('gst') || lower.includes('tax')) {
        reply = `GST is computed automatically across your 50/50 CGST & SGST accounts on all HSN 4412 (Plywood) and HSN 8302 (Hardware) sales invoices.`;
      } else {
        reply = `Based on your live books, your business has ₹${(dashData?.sales || 0).toLocaleString('en-IN')} in total recorded sales and ₹${(dashData?.cashBank || 0).toLocaleString('en-IN')} in available Cash & Bank accounts.`;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'ai',
          text: reply,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          dataCard: card,
        },
      ]);
    } catch (e) {
      console.error(e);
    } finally {
      setThinking(false);
    }
  };

  const quickPrompts = [
    'What is our total sales revenue?',
    'Check inventory and low stock items',
    'Who has outstanding dues?',
    'What is our cash and bank balance?',
  ];

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="bg-white p-4 rounded-md border border-zinc-200 shadow-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[#420f48] text-white">
            <Sparkles size={20} className="text-amber-300" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-zinc-800">ERP AI Copilot</h1>
            <p className="text-xs text-zinc-500">
              Autonomous business intelligence agent connected to your SQLite database
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded text-xs font-semibold flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          Live DB Connected
        </span>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((p, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(p)}
            className="px-3 py-1.5 bg-white hover:bg-purple-50 text-zinc-700 hover:text-[#420f48] border border-zinc-200 hover:border-purple-300 rounded text-xs font-medium transition-colors shadow-xs cursor-pointer"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Chat Messages Container */}
      <div className="bg-white rounded-md border border-zinc-200 shadow-xs h-[480px] flex flex-col overflow-hidden">
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.sender === 'ai' && (
                <div className="w-8 h-8 rounded-full bg-[#420f48] text-white flex items-center justify-center shrink-0">
                  <Bot size={15} />
                </div>
              )}

              <div
                className={`max-w-[80%] rounded-lg p-3 text-xs space-y-2 ${
                  m.sender === 'user'
                    ? 'bg-[#420f48] text-white rounded-tr-none'
                    : 'bg-zinc-100 text-zinc-800 rounded-tl-none border border-zinc-200'
                }`}
              >
                <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                {m.dataCard && (
                  <div className="bg-white text-zinc-800 p-2.5 rounded border border-purple-200 shadow-2xs space-y-1">
                    <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider">
                      {m.dataCard.title}
                    </span>
                    <div className="text-base font-bold text-[#420f48]">{m.dataCard.value}</div>
                    <div className="text-[11px] text-zinc-600">{m.dataCard.subtitle}</div>
                  </div>
                )}
                <span
                  className={`text-[10px] block text-right ${
                    m.sender === 'user' ? 'text-purple-200' : 'text-zinc-400'
                  }`}
                >
                  {m.time}
                </span>
              </div>

              {m.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-zinc-700 text-white flex items-center justify-center shrink-0">
                  <User size={15} />
                </div>
              )}
            </div>
          ))}

          {thinking && (
            <div className="flex items-center gap-2 text-zinc-500 text-xs pl-2">
              <Bot size={15} className="animate-spin text-[#420f48]" />
              <span>Analyzing accounting records...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-zinc-200 bg-zinc-50 flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask about sales, profits, stock, customers, or GST..."
            className="flex-1 bg-white border border-zinc-200 rounded px-3 py-2 text-xs focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]/20"
          />
          <button
            onClick={() => handleSend()}
            className="px-4 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Send size={13} />
            <span>Ask</span>
          </button>
        </div>
      </div>
    </div>
  );
}
