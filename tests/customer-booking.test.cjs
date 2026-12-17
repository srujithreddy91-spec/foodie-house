// Run with: node --test tests/customer-booking.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'customer.js'), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/\ninit\(\);\s*$/, '');

function harness(result) {
  const elements = new Map();
  const handlers = new Map();
  const calls = [];
  const button = {disabled: false, textContent: 'Send reservation request'};
  const fields = {customer_name:'Test Guest', phone:'0000000000', table_number:'T05',
    guests:'2', booking_date:'2027-01-01', booking_time:'7:00 PM', email:'test@example.invalid', notes:''};
  let resets = 0;
  function getElementById(id) {
    if (!elements.has(id)) elements.set(id, {
      textContent:'', className:'', addEventListener(type, callback) {handlers.set(id+':'+type, callback);},
      querySelector() {return button;}, reset() {resets++;}, fields
    });
    return elements.get(id);
  }
  const context = vm.createContext({document:{getElementById}, FormData:class {
    constructor(form) {this.fields = form.fields;}
    get(name) {return this.fields[name] ?? null;}
  }, Date, mockDB:{rpc:async(name,args)=>{calls.push({name,args}); await Promise.resolve(); if (result instanceof Error) throw result; return result;}}});
  vm.runInContext(source + '\ndb = mockDB;', context);
  function submit() {
    const event = {preventDefault(){}, currentTarget:getElementById('bookingForm')};
    const submitted = handlers.get('bookingForm:submit')(event);
    // Browsers clear currentTarget as soon as synchronous event dispatch finishes.
    event.currentTarget = null;
    return submitted;
  }
  return {submit, button, calls, resets:()=>resets, message:()=>getElementById('bookingMessage').textContent};
}

test('email booking RPC, form clears after success and repeat click is ignored', async()=>{
  const h = harness({data:{booking_id:'test-id',status:'pending'},error:null});
  const first = h.submit();
  await h.submit();
  await first;
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].name,'create_booking');
  assert.equal(h.calls[0].args.p_email,'test@example.invalid');
  assert.equal(h.resets(),1);
  assert.match(h.message(),/Awaiting restaurant confirmation/);
  assert.equal(h.button.disabled,false);
});

test('server rejection preserves the form and enables the button', async()=>{
  const h = harness({error:{message:'Table unavailable'}});
  await h.submit();
  assert.equal(h.resets(),0);
  assert.equal(h.message(),'Table unavailable');
  assert.equal(h.button.disabled,false);
});

test('network exception keeps entered values', async()=>{
  const h = harness(new Error('Failed to fetch'));
  await h.submit();
  assert.equal(h.resets(),0);
  assert.equal(h.button.disabled,false);
});

test('missing acknowledgement does not clear form or claim success', async()=>{
  const h = harness({data:null,error:null});
  await h.submit();
  assert.equal(h.resets(),0);
  assert.match(h.message(),/confirmation was not received/);
});
