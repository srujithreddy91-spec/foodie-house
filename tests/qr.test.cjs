const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname,'..','customer.js'),'utf8')
  .replace(/^import .*;\n/gm,'').replace(/\ninit\(\);\s*$/, '');
function harness(search, storage = new Map(), calls = []) {
  const elements = {};
  function element(id) {
    return elements[id] ??= {value:'',elements:{customer_name:{closest:()=>({})},phone:{closest:()=>({})},table_number:{}},
      addEventListener(){},reset(){},replaceChildren(){},scrollIntoView(){}};
  }
  const api = {rpc:async(name,args)=>{
    calls.push({name,args});
    const receipt={order_id:'example',order_number:27,total:179};
    if(name==='identify_qr_table' && args.p_qr_token!=='demo') throw Error('Invalid QR');
    if(name==='place_session_order_idempotent' && calls.filter(c=>c.name===name).length===1) throw Error('Lost response');
    return {data:({
      identify_qr_table:{table_number:'T05'},
      place_qr_first_order:{...receipt,customer_token:'test-only'},
      get_customer_session:{table_number:'T05',session_id:'session',session_status:storage.has('accepted')?'active':'pending'},
      get_session_bill:{orders:[],total:179, session_status:calls.some(c=>c.name==='request_session_bill')?'bill_requested':'active'},
      request_session_bill:{session_status:'bill_requested'},
      place_session_order_idempotent:{...receipt,order_number:28},
      place_takeaway_order:receipt
    })[name]};
  }};
  const context=vm.createContext({document:{getElementById:element,createElement:()=>({})},
    URLSearchParams,location:{search},crypto:require('node:crypto'),api,
    sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)},
    FormData:class {get(){return 'test'}}});
  const run=code=>vm.runInContext(code,context);
  run(source+'\ndb=api; cart.set("a",{item:{id:"a",price:179},quantity:1});');
  return {element,run,calls};
}
test('unverified QR blocks checkout',async()=>{
  const h=harness('?qr=bad');
  await h.run('startOrdering()');
  await h.run('submitOrder(false)');
  assert.equal(h.calls.length,1);
  assert.equal(h.element('placeOrderButton').disabled,true);
});
test('takeaway uses dedicated guest function',async()=>{
  const h=harness('');
  await h.run('startOrdering()');
  await h.run('submitOrder(false)');
  assert.equal(h.calls[0].name,'place_takeaway_order');
});
test('waiter acceptance, lost response, reload and retry with identical request',async()=>{
  const store=new Map(),calls=[];
  let h=harness('?qr=demo',store,calls);
  await h.run('startOrdering()');
  await h.run('submitOrder(false)');
  assert.equal(h.element('placeOrderButton').disabled,true);
  store.set('accepted',true);
  await h.run('runVisit(refreshVisit)');
  assert.equal(h.element('placeOrderButton').disabled,false);
  await h.run('cart.set("a",{item:{id:"a",price:179},quantity:1});submitOrder(false)');
  assert.equal(h.element('requestBill').disabled,true);
  h=harness('?qr=demo',store,calls);
  await h.run('startOrdering()');
  assert.equal(h.element('retryVisit').hidden,false);
  await h.run('submitOrder(true)');
  const attempts=calls.filter(c=>c.name==='place_session_order_idempotent');
  assert.equal(attempts.length,2);
  assert.ok(attempts[0].args.p_request_id);
  assert.equal(JSON.stringify(attempts[0].args),JSON.stringify(attempts[1].args));
  assert.match(h.element('visitReceipt').textContent,/#28/);
  assert.equal(h.element('retryVisit').hidden,true);
});
