'use client';
import { useState } from 'react';

export default function MockFunder() {
  const [s, setS] = useState(1);
  const [solved, setSolved] = useState(false);
  const [otp, setOtp] = useState('');
  const [done, setDone] = useState(false);
  const box: React.CSSProperties = { display: 'block', width: '100%', padding: 10, margin: '6px 0 14px', border: '1px solid #bbb', borderRadius: 6 };
  const btn: React.CSSProperties = { padding: '10px 22px', borderRadius: 6, border: 0, background: '#0e2a5c', color: '#fff', fontWeight: 700, cursor: 'pointer' };
  return (
    <div style={{ maxWidth: 560, margin: '40px auto', padding: 24, fontFamily: 'system-ui', background: '#fff', border: '1px solid #ddd', borderRadius: 10 }}>
      <h2>Sample Funder Bursary 2027 (demo)</h2>
      <p style={{ color: '#666' }}>Step {Math.min(s, 6)} of 6</p>
      {done ? <h3 style={{ color: '#18a058' }}>Application submitted. Reference SF-2027-0001</h3> : (<>
        {s === 1 && (<div>
          <label>Full name<input style={box} /></label>
          <label>ID number<input style={box} /></label>
          <label>Email<input style={box} /></label>
          <label>Phone<input style={box} /></label>
          <button style={btn} onClick={() => setS(2)}>Next</button></div>)}
        {s === 2 && (<div>
          <label>Parent / guardian name<input style={box} /></label>
          <label>Parent phone<input style={box} /></label>
          <label>Next of kin name<input style={box} /></label>
          <button style={btn} onClick={() => setS(3)}>Next</button></div>)}
        {s === 3 && (<div>
          <label>ID copy <input id="id-doc" type="file" style={box} /></label>
          <label>Matric results <input id="results-doc" type="file" style={box} /></label>
          <input id="income-doc" type="file" hidden onChange={(e) => (e.target.dataset.ok = '1')} />
          <button type="button" style={{ ...btn, background: '#555' }} onClick={() => document.getElementById('income-doc')?.click()}>Upload proof of income</button>
          <div style={{ marginTop: 16 }}><button style={btn} onClick={() => setS(4)}>Next</button></div></div>)}
        {s === 4 && (<div>
          <div className={'fake-captcha' + (solved ? ' solved' : '')} style={{ border: '1px solid #ccc', padding: 16, borderRadius: 6, background: '#f7f7f7', marginBottom: 16 }}>
            <label><input type="checkbox" checked={solved} onChange={(e) => setSolved(e.target.checked)} /> I am not a robot</label>
          </div>
          <button style={btn} disabled={!solved} onClick={() => setS(5)}>Next</button></div>)}
        {s === 5 && (<div>
          <p>We sent a one-time PIN to your phone.</p>
          <input style={box} placeholder="Enter OTP" value={otp} onChange={(e) => setOtp(e.target.value)} />
          <button style={btn} onClick={() => /^\d{4}$/.test(otp) && setS(6)}>Verify</button>
          <p style={{ color: '#888', fontSize: 12 }}>Demo: any 4 digits work.</p></div>)}
        {s === 6 && (<div>
          <p style={{ color: '#18a058' }}>Verified &#10003;</p>
          <p>Review your details, then submit.</p>
          <button style={{ ...btn, background: '#18a058' }} onClick={() => setDone(true)}>Submit application</button></div>)}
      </>)}
    </div>
  );
}
