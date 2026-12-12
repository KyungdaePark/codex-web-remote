import assert from 'node:assert/strict';
import test from 'node:test';
import {pairingCode} from '../public/scanner.js';
import {pairCode} from '../public/wire.js';

test('Scanner accepts only a pairing code or the root invite of this origin',()=>{
  const code=pairCode();
  const origin='https://demo.example';
  const url=origin+'/#pair='+code;
  for(const value of [code,url,code.toLowerCase().match(/..../g).join('-')]) assert.equal(pairingCode(value,origin),code);
  for(const value of [null,'','nope','A'.repeat(31),'U'.repeat(32),url+'#lost',url+'&x=1',
    'https://demo.example.attacker.invalid/#pair='+code,'https://user@demo.example/#pair='+code,
    'https://demo.example:4000/#pair='+code,'https://demo.example/other#pair='+code,
    'https://demo.example/?foo=bar#pair='+code,'javascript:alert(42)#pair='+code,
    'http://demo.example/#pair='+code,'file:///tmp/a#pair='+code]) assert.equal(pairingCode(value,origin),null);
});
