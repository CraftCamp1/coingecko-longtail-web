import { useState } from 'react';
import { Modal } from './Modal';
import type { ApiSettings, ApiTier } from '../types';

interface ApiKeyModalProps {
  settings: ApiSettings;
  onSave: (next: ApiSettings) => void;
  onClose: () => void;
}

export function ApiKeyModal({ settings, onSave, onClose }: ApiKeyModalProps) {
  const [tier, setTier] = useState<ApiTier>(settings.tier);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [solanaRpcUrl, setSolanaRpcUrl] = useState(settings.solanaRpcUrl);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      tier: apiKey.trim() ? tier : 'public',
      apiKey: tier === 'public' ? '' : apiKey.trim(),
      solanaRpcUrl: solanaRpcUrl.trim() || 'https://solana-rpc.publicnode.com',
    });
    onClose();
  };

  return (
    <Modal titleId="api-settings-title" onClose={onClose}>
      <div className="modal-panel modal-panel-sm">
        <div className="modal-header">
          <h2 id="api-settings-title" className="modal-title">
            CoinGecko API & RPC Settings
          </h2>
          <button type="button" className="icon-btn" aria-label="Close settings" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <p className="muted-note">
            Public access uses GeckoTerminal without a key. For higher limits, add a Demo or Pro
            key. This browser saves it locally and sends it to CoinGecko with your requests.
          </p>

          <label className="field-group">
            <span>CoinGecko API Tier</span>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as ApiTier)}
              className="input-control"
            >
              <option value="public">Public GeckoTerminal Onchain API (Free, no key)</option>
              <option value="demo">CoinGecko Demo API (x-cg-demo-api-key)</option>
              <option value="pro">CoinGecko Analyst / Pro API (x-cg-pro-api-key)</option>
            </select>
          </label>

          {tier !== 'public' && (
            <label className="field-group">
              <span>API Key</span>
              <input
                type="password"
                required
                pattern=".*\S.*"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="CG-..."
                autoComplete="off"
                className="input-control mono"
              />
            </label>
          )}

          <label className="field-group">
            <span>Solana Mainnet RPC URL (read-only mint check)</span>
            <input
              type="url"
              value={solanaRpcUrl}
              onChange={(e) => setSolanaRpcUrl(e.target.value)}
              placeholder="https://solana-rpc.publicnode.com"
              className="input-control mono"
            />
          </label>

          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setTier('public');
                setApiKey('');
                setSolanaRpcUrl('https://solana-rpc.publicnode.com');
              }}
            >
              Reset Defaults
            </button>
            <button type="submit" className="btn-primary">
              Save & Refresh
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
