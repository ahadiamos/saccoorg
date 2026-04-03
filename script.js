<script id="app-script">
    // Allow CTRL+U (browser default) but block right-click context menu
    document.addEventListener('contextmenu', e => e.preventDefault());

    // -----------------------------
    // Data Model (Offline)
    // -----------------------------
    const STORAGE_KEY = 'SGMS_OFFLINE_DATA_V4';
    const BACKUP_VERSION = '4.0';

    let currentUser = null;
    let loanTab = 'Pending';
    let distPeriod = 'monthly';

    const defaultData = () => ({
      meta: { version: BACKUP_VERSION, createdAt: new Date().toISOString() },
      settings: {
        name: 'Sacco Management System',
        vision: 'Financial Empowerment for All',
        logo: '',
        phone: '0780499004',
        email: 'mbsdigitalsoftwaretech.Solutions@gmail.com',
        location: 'Uganda',
        adminPassword: 'admin123',
        subscriptionEndDate: null,
        subscriptionDays: 30,
        loanApplicationFee: 20000,
        loanProcessingFeeRate: 1,
        commissioningFeeRate: 0.5,
        developmentFundRate: 0.5,
        sharePrice: 10000
      },
      members: [],
      transactions: [],
      loans: [],
      expenses: [],
      interestDistributions: [],
      shareDividendDistributions: [],
      lastDistributionDate: { daily:null, weekly:null, monthly:null, annually:null },
      googleDriveData: { connected: false, lastSync: null, fileId: null },
      loanPayments: []
    });

    let DB = defaultData();

    // -----------------------------
    // Utils
    // -----------------------------
    const $ = (id) => document.getElementById(id);
    const todayISO = () => new Date().toISOString().split('T')[0];

    function formatDate(x){
      if(!x) return 'N/A';
      const d = new Date(x);
      if(String(x).length === 10) { // yyyy-mm-dd
        const parts = x.split('-');
        const dd = new Date(parts[0], parts[1]-1, parts[2]);
        return dd.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
      }
      return d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
    }
    function money(n){ return 'UGX ' + num(n); }
    function num(n){
      const v = Number(n||0);
      return v.toLocaleString('en-US',{maximumFractionDigits:2});
    }
    function safeParseNumber(x){ const v = Number(x); return Number.isFinite(v) ? v : 0; }
    function id(){ return String(Date.now()) + '-' + Math.random().toString(16).slice(2); }
    function clone(o){ return JSON.parse(JSON.stringify(o)); }

    function toast(msg, type='info'){
      const toastContainer = $('toastContainer');
      const toast = document.createElement('div');
      toast.className = `toast ${type}`;
      toast.textContent = msg;
      toastContainer.appendChild(toast);
      
      setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
      }, 3000);
    }

    // Convert a number to words (simple; integer only)
    function numberToWords(number){
      number = Math.floor(Number(number||0));
      const units=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
      const tens=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
      if(number===0) return 'Zero';
      function conv(n){
        if(n<20) return units[n];
        if(n<100) return tens[Math.floor(n/10)] + (n%10? ' '+units[n%10]:'');
        if(n<1000) return units[Math.floor(n/100)]+' Hundred'+(n%100?' and '+conv(n%100):'');
        if(n<1000000) return conv(Math.floor(n/1000))+' Thousand'+(n%1000?' '+conv(n%1000):'');
        if(n<1000000000) return conv(Math.floor(n/1000000))+' Million'+(n%1000000?' '+conv(n%1000000):'');
        return conv(Math.floor(n/1000000000))+' Billion'+(n%1000000000?' '+conv(n%1000000000):'');
      }
      return conv(number);
    }

    // -----------------------------
    // Storage
    // -----------------------------
    function loadDB(){
      try{
        const raw = localStorage.getItem(STORAGE_KEY);
        if(raw){
          DB = JSON.parse(raw);

          // Backward compatibility
          DB.meta = DB.meta || { version: BACKUP_VERSION, createdAt: new Date().toISOString() };
          DB.settings = DB.settings || defaultData().settings;
          DB.members = DB.members || [];
          DB.transactions = DB.transactions || [];
          DB.loans = DB.loans || [];
          DB.expenses = DB.expenses || [];
          DB.interestDistributions = DB.interestDistributions || [];
          DB.shareDividendDistributions = DB.shareDividendDistributions || [];
          DB.lastDistributionDate = DB.lastDistributionDate || { daily:null, weekly:null, monthly:null, annually:null };
          DB.googleDriveData = DB.googleDriveData || { connected: false, lastSync: null, fileId: null };
          DB.loanPayments = DB.loanPayments || [];

          // Default share price if not set
          DB.settings.sharePrice = DB.settings.sharePrice || 10000;
          
          // Default commissioning fee rate and development fund rate
          DB.settings.commissioningFeeRate = DB.settings.commissioningFeeRate || 0.5;
          DB.settings.developmentFundRate = DB.settings.developmentFundRate || 0.5;

          // Ensure subscription end
          if(!DB.settings.subscriptionEndDate){
            const end = new Date();
            end.setDate(end.getDate() + (DB.settings.subscriptionDays||30));
            DB.settings.subscriptionEndDate = end.toISOString();
            saveDB();
          }
        } else {
          DB = defaultData();
          const end = new Date();
          end.setDate(end.getDate() + DB.settings.subscriptionDays);
          DB.settings.subscriptionEndDate = end.toISOString();
          saveDB();
        }
      }catch(e){
        console.error("Error loading saved data:", e);
        DB = defaultData();
        const end = new Date();
        end.setDate(end.getDate() + DB.settings.subscriptionDays);
        DB.settings.subscriptionEndDate = end.toISOString();
        saveDB();
        toast('Error loading saved data. Starting with default settings.', 'warning');
      }
    }
    
    function saveDB(){
      try{
        localStorage.setItem(STORAGE_KEY, JSON.stringify(DB));
        if(DB.googleDriveData.connected) {
          scheduleDriveSync();
        }
        return true;
      }catch(e){
        console.error("Failed to save data to localStorage:", e);
        // Try to optimize storage by removing non-essential data
        try {
          const tempDB = clone(DB);
          // Remove any large non-essential data if needed
          localStorage.setItem(STORAGE_KEY, JSON.stringify(tempDB));
          return true;
        } catch(e2) {
          console.error("Still failed to save even after optimization:", e2);
          toast("Failed to save data. Try exporting a backup now.", "error");
          return false;
        }
      }
    }
    
    // Save data before page unload
    window.addEventListener('beforeunload', saveDB);
    
    // Periodic autosave
    setInterval(() => {
      const saved = saveDB();
      if (!saved) {
        toast("Autosave failed. Please export a backup now.", "warning");
      }
    }, 30000);

    // -----------------------------
    // Developer Access and Subscription
    // -----------------------------
    function checkDeveloperCode() {
      const code = $('developerCode').value;
      if(code === 'PROFESSEURK.MBEBA1994/PAID') {
        $('developerAccessOverlay').style.display = 'none';
        
        // Check subscription next
        if(checkSubscription()) {
          $('loginScreen').style.display = 'flex';
        } else {
          $('subscriptionOverlay').style.display = 'flex';
        }
        
        // Save in localStorage that code was verified for this browser
        localStorage.setItem('developerVerified', 'true');
        
        toast('Developer access granted!', 'success');
      } else {
        toast('Invalid developer code', 'error');
      }
    }

    function checkSubscription(){
      try {
        const end = new Date(DB.settings.subscriptionEndDate);
        const now = new Date();
        if(now > end){
          $('subscriptionOverlay').style.display='flex';
          $('loginScreen').style.display='none';
          $('appShell').style.display='none';
          return false;
        }
        $('subscriptionOverlay').style.display='none';
        return true;
      } catch(e) {
        console.error("Subscription check error:", e);
        // Set a new subscription end date in case of error
        const end = new Date();
        end.setDate(end.getDate() + 30);
        DB.settings.subscriptionEndDate = end.toISOString();
        saveDB();
        return true;
      }
    }
    
    function unlockSystem(){
      const code = $('unlockCode').value;
      if(code === 'PROFESSEURK.MBEBA1994/PAID'){
        const end = new Date();
        end.setDate(end.getDate() + 30);
        DB.settings.subscriptionEndDate = end.toISOString();
        saveDB();
        $('subscriptionOverlay').style.display='none';
        $('loginScreen').style.display='flex';
        toast('System unlocked successfully!', 'success');
      } else {
        toast('Invalid access code!', 'error');
      }
    }
    
    function verifyDeveloperForSubscription() {
      const code = $('subDevCode').value;
      if(code === 'PROFESSEURK.MBEBA1994/PAID') {
        $('subDays').disabled = false;
        $('verifyDevBtn').disabled = true;
        $('updateSubBtn').disabled = false;
        toast('Developer access verified. You can now update the subscription.', 'success');
      } else {
        toast('Invalid developer code', 'error');
      }
    }

    // -----------------------------
    // Login / Logout
    // -----------------------------
    function updateLoginUI(){
      $('loginGroupName').textContent = DB.settings.name || 'Sacco Management System';

      // logo
      const logo = DB.settings.logo || '';
      const box = $('loginLogoBox');
      box.innerHTML = logo ? `<img src="${logo}" alt="Logo"/>` : `<span style="font-weight:900;color:#6b7280">LOGO</span>`;

      // auto year copyright
      const year = new Date().getFullYear();
      $('loginCopyright').textContent =
        `©${year} MBEBAICT-B Digital Software Tech.Solutions0780499004/mbsdigitalsoftwaretech.Solutions@gmail.com`;
    }

    function loginUser(){
      if(!checkSubscription()) return;

      const portal = $('loginPortal').value;
      const username = $('loginUsername').value.trim();
      const password = $('loginPassword').value;

      if(!username || !password){
        toast('Please enter both username and password', 'error');
        return;
      }

      if(portal==='admin'){
        if(username==='admin' && password===DB.settings.adminPassword){
          currentUser = { role:'admin', name:'Administrator', username:'admin' };
          openApp();
        }else{
          toast('Invalid admin credentials', 'error');
        }
      }else{
        const member = DB.members.find(m => (m.accountNumber===username || m.phone===username));
        if(member && member.password === password){
          currentUser = { role:'member', name: member.firstName+' '+member.lastName, username: member.accountNumber, memberId: member.id };
          openApp();
        }else{
          toast('Invalid member credentials', 'error');
        }
      }
    }

    function logoutUser(){
      currentUser = null;
      $('appShell').style.display='none';
      $('loginScreen').style.display='flex';
      $('loginUsername').value='';
      $('loginPassword').value='';
      closeSidebarOnMobile();
      toast('Logged out successfully', 'success');
    }

    function openApp(){
      $('loginScreen').style.display='none';
      $('appShell').style.display='block';
      renderShell();
      navigate('dashboard');
      toast('Welcome! System ready offline.', 'success');
    }

    // -----------------------------
    // Navigation / Menu
    // -----------------------------
    function renderShell(){
      // sidebar header
      const logo = DB.settings.logo || '';
      $('sidebarLogoBox').innerHTML = logo ? `<img src="${logo}" alt="Logo"/>` : `<span style="font-weight:900;opacity:.85">LOGO</span>`;
      $('sidebarGroupName').textContent = DB.settings.name;
      $('sidebarUserName').textContent = currentUser.name;
      $('sidebarUserRole').textContent = currentUser.role==='admin' ? 'Administrator' : 'Member';
      $('currentUserBadge').textContent = currentUser.name;

      // menu
      const menu = $('menu');
      menu.innerHTML = '';
      const items = currentUser.role==='admin' ? [
        {k:'dashboard', t:'Dashboard'},
        {k:'register', t:'Register Member'},
        {k:'members', t:'All Members'},
        {k:'transactions', t:'Transactions'},
        {k:'loans', t:'Loan Applications', dot:'overdueLoans'},
        {k:'interest', t:'Interest Distribution'},
        {k:'shares', t:'Shares Management'},
        {k:'expenses', t:'Expenses'},
        {k:'reports', t:'Reports'},
        {k:'settings', t:'Settings'}
      ] : [
        {k:'dashboard', t:'Dashboard'},
        {k:'members', t:'My Details'},
        {k:'transactions', t:'My Transactions'},
        {k:'loans', t:'My Loans', dot:'overdueLoans'},
        {k:'shares', t:'My Shares'}
      ];

      items.forEach((it, idx)=>{
        const div = document.createElement('div');
        div.className = 'menuItem' + (idx===0?' active':'');
        div.dataset.key = it.k;
        div.onclick = ()=>navigate(it.k);

        const left = document.createElement('div');
        left.className='menuLeft';
        left.innerHTML = `<span style="width:18px;display:inline-block">•</span><span>${it.t}</span>`;

        const right = document.createElement('div');
        right.innerHTML = `<span class="dot" id="dot_${it.dot||''}"></span>`;
        div.appendChild(left);
        div.appendChild(right);
        menu.appendChild(div);
      });

      refreshOverdueDot();
    }

    function navigate(key){
      document.querySelectorAll('.menuItem').forEach(x=>x.classList.remove('active'));
      const mi = document.querySelector(`.menuItem[data-key="${key}"]`);
      if(mi) mi.classList.add('active');

      // hide all
      document.querySelectorAll('.section').forEach(s=>s.classList.add('hidden'));
      const sec = $('section_'+key);
      if(sec) sec.classList.remove('hidden');

      const titleMap = {
        dashboard:'Dashboard',
        register:'Register New Member',
        members:'Members',
        transactions:'Transactions',
        loans:'Loan Applications',
        interest:'Interest Distribution',
        shares:'Shares Management',
        expenses:'Expenses',
        reports:'Reports',
        settings:'Settings'
      };
      $('pageTitle').textContent = titleMap[key] || 'Dashboard';
      $('pageSubtitle').textContent = (key==='dashboard') ? 'Overview' : 'Management';

      closeSidebarOnMobile();
      loadSection(key);
    }

    function loadSection(key){
      // set dates
      if(key==='transactions'){ $('tDate').value = todayISO(); }
      if(key==='expenses'){ $('eDate').value = todayISO(); }
      if(key==='interest'){ $('distDate').value = todayISO(); }

      // load content
      if(key==='dashboard') renderDashboard();
      if(key==='register') {/* nothing */}
      if(key==='members') renderMembersTable();
      if(key==='transactions') { populateMemberSelects(); renderTxTable(); renderSelectedMemberSummary(); }
      if(key==='loans') { populateLoanSelects(); renderLoansTable(); updateLoanCalcAndGuarantors(); }
      if(key==='interest') { renderInterest(); }
      if(key==='shares') { renderSharesSection(); }
      if(key==='expenses') { renderExpenses(); }
      if(key==='reports') { initReportDates(); populateReportMembers(); $('repOut').innerHTML=''; }
      if(key==='settings') { loadSettingsForm(); updateDriveConnectionUI(); }
    }

    function toggleSidebar(){ $('sidebar').classList.toggle('open'); }
    function closeSidebarOnMobile(){
      if(window.innerWidth < 992) $('sidebar').classList.remove('open');
    }
    window.addEventListener('resize', closeSidebarOnMobile);

    // -----------------------------
    // Core Calculations
    // -----------------------------
    function memberName(mid){
      const m = DB.members.find(x=>x.id===mid);
      return m ? (m.firstName+' '+m.lastName) : 'N/A';
    }
    function memberAccount(mid){
      const m = DB.members.find(x=>x.id===mid);
      return m ? m.accountNumber : 'N/A';
    }
    function calcMemberSavings(mid){
      let total = 0;
      for(const t of DB.transactions){
        if(t.memberId !== mid) continue;
        if(t.type==='Savings' || t.type==='Fixed Savings' || t.type==='Interest Distribution') total += t.amount;
        if(t.type==='Withdrawal') total -= t.amount;
      }
      return total;
    }
    
    function calcMemberShares(mid){
      let shares = 0;
      for(const t of DB.transactions){
        if(t.memberId !== mid) continue;
        if(t.type === 'Share Purchase') shares += (t.shares || 0);
        if(t.type === 'Share Selling') shares -= (t.shares || 0);
      }
      return shares;
    }
    
    function calcTotals(){
      let totals = {
        totalMembers: DB.members.length,
        totalSavings:0,
        totalFixedSavings:0,
        totalWithdrawals:0,
        membershipFees:0,
        loanAppFees:0,
        loansGiven:0,
        loansReturned:0,
        interestExpected:0,
        interestEarned:0,
        totalExpenses:0,
        developmentFund:0,
        loanProcFees:0,
        welfareFees:0,
        passbookFees:0,
        totalShareValue:0,
        totalShares:0,
        commissioningFees:0,
        cashInCashierPocket:0,
        cashDepositedInBank:0
      };

      for(const t of DB.transactions){
        switch(t.type){
          case 'Savings': totals.totalSavings += t.amount; break;
          case 'Fixed Savings': totals.totalFixedSavings += t.amount; break;
          case 'Withdrawal': totals.totalWithdrawals += t.amount; break;
          case 'Membership Fee': totals.membershipFees += t.amount; break;
          case 'Loan Application Fee': totals.loanAppFees += t.amount; break;
          case 'Development Fund': totals.developmentFund += t.amount; break;
          case 'Loan Processing Fee': totals.loanProcFees += t.amount; break;
          case 'Welfare Fee': totals.welfareFees += t.amount; break;
          case 'Buying member passbook': totals.passbookFees += t.amount; break;
          case 'Loan': totals.loansGiven += t.amount; break;
          case 'Loan Repayment': totals.loansReturned += t.amount; break;
          case 'Loan Interest': totals.interestEarned += t.amount; break;
          case 'Commissioning Fee': totals.commissioningFees += t.amount; break;
          case 'Keep Sacco Cash in Cashier Pocket': totals.cashInCashierPocket += t.amount; break;
          case 'Deposit Sacco Cash Balance in Bank Account': 
            totals.cashDepositedInBank += t.amount; 
            totals.cashInCashierPocket -= t.amount; // Reduce from cashier pocket
            break;
          case 'Share Purchase': 
            totals.totalShares += (t.shares || 0);
            totals.totalShareValue += t.amount;
            break;
          case 'Share Selling': 
            totals.totalShares -= (t.shares || 0);
            break;
        }
      }

      // expected interest from approved loans
      for(const l of DB.loans){
        if(l.status==='Approved') totals.interestExpected += (l.interestAmount||0);
      }

      // Total expenses deducted from cashier pocket
      for(const e of DB.expenses) {
        totals.totalExpenses += e.amount;
        totals.cashInCashierPocket = Math.max(0, totals.cashInCashierPocket - e.amount);
      }

      // Cash at Bank (Treasury)
      const treasury =
        totals.totalSavings +
        totals.totalFixedSavings +
        totals.membershipFees +
        totals.loanAppFees +
        totals.developmentFund +
        totals.loanProcFees +
        totals.welfareFees +
        totals.passbookFees +
        totals.loansReturned +
        totals.interestEarned +
        totals.totalShareValue +
        totals.commissioningFees +
        totals.cashDepositedInBank
        - totals.totalWithdrawals
        - totals.loansGiven
        - totals.totalExpenses
        - totals.cashInCashierPocket;

      totals.treasury = Math.max(0, treasury);
      
      // Ensure cashier pocket never goes negative
      totals.cashInCashierPocket = Math.max(0, totals.cashInCashierPocket);
      
      return totals;
    }

    // -----------------------------
    // Dashboard
    // -----------------------------
    function renderDashboard(){
      const t = calcTotals();
      const metrics = [
        ['Total Members', t.totalMembers],
        ['Total Savings', money(t.totalSavings)],
        ['Fixed Savings', money(t.totalFixedSavings)],
        ['Total Withdrawals', money(t.totalWithdrawals)],
        ['Membership Fees', money(t.membershipFees)],
        ['Loan Application Fees', money(t.loanAppFees)],
        ['Loans Given', money(t.loansGiven)],
        ['Loans Returned', money(t.loansReturned)],
        ['Interest Expected', money(t.interestExpected)],
        ['Interest Earned', money(t.interestEarned)],
        ['Total Expenses', money(t.totalExpenses)],
        ['Development Fund', money(t.developmentFund)],
        ['Loan Processing Fees', money(t.loanProcFees)],
        ['Commissioning Fees', money(t.commissioningFees)],
        ['Welfare Fees', money(t.welfareFees)],
        ['Passbook Fees', money(t.passbookFees)],
        ['Total Shares', t.totalShares],
        ['Share Value', money(t.totalShareValue)],
        ['Sacco Cash in Cashier Pocket', money(t.cashInCashierPocket)],
        ['Total Sacco Cash at Bank', money(t.treasury)]
      ];

      const grid = $('metricsGrid');
      grid.innerHTML = '';
      for(const [title, value] of metrics){
        const div = document.createElement('div');
        div.className='metric';
        div.innerHTML = `<div><div class="t">${title}</div><div class="v">${value}</div></div><div style="opacity:.35;font-weight:900">UGX</div>`;
        grid.appendChild(div);
      }

      // recent tx
      const body = $('recentTxBody');
      const tx = [...DB.transactions].slice(-10).reverse();
      if(tx.length===0){
        body.innerHTML = `<tr><td colspan="4" style="text-align:center">No transactions</td></tr>`;
      }else{
        body.innerHTML = tx.map(x=>`
          <tr>
            <td>${formatDate(x.date)}</td>
            <td>${memberName(x.memberId)}</td>
            <td>${x.type}${x.description?': '+x.description:''}</td>
            <td>${money(x.amount)}</td>
          </tr>
        `).join('');
      }

      refreshOverdueDot();
    }

    // -----------------------------
    // Members
    // -----------------------------
    function generateAccountNumber(){
      const prefix = (DB.settings.name || 'SGMS').substring(0,4).toUpperCase().replace(/\s/g,'');
      const number = String(DB.members.length+1).padStart(6,'0');
      return prefix + number;
    }
    function previewImage(evt, targetId){
      const file = evt.target.files && evt.target.files[0];
      const box = $(targetId);
      if(!file){ box.textContent='No image'; return; }
      const reader = new FileReader();
      reader.onload = (e)=>{ box.innerHTML = `<img src="${e.target.result}" style="max-width:100%;max-height:220px;border-radius:12px"/>`; };
      reader.readAsDataURL(file);
    }
    function toggleOther(selectId, wrapId, otherValue='Other'){
      const v = $(selectId).value;
      const wrap = $(wrapId);
      if(v === otherValue) wrap.classList.remove('hidden');
      else wrap.classList.add('hidden');
    }

    function registerMember(e){
      e.preventDefault();
      const accType = $('mType').value;
      let finalType = accType;
      if(accType==='Other'){
        finalType = $('mTypeOther').value.trim();
        if(!finalType){ toast('Please specify the account type', 'error'); return; }
      }
      let accNo = $('mAccCustom').value.trim();
      if(!accNo) accNo = generateAccountNumber();
      if(DB.members.some(m=>m.accountNumber===accNo)){
        toast('This account number already exists. Use another.', 'error'); return;
      }

      const file = $('mPhoto').files[0];
      const done = (photoData)=>{
        const pass = 'member' + String(Date.now()).slice(-6);
        const m = {
          id: id(),
          accountNumber: accNo,
          firstName: $('mFirst').value.trim(),
          lastName: $('mLast').value.trim(),
          dob: $('mDob').value,
          gender: $('mGender').value,
          nin: $('mNin').value.trim(),
          nationality: $('mNat').value.trim(),
          phone: $('mPhone').value.trim(),
          email: $('mEmail').value.trim(),
          district: $('mDistrict').value.trim(),
          village: $('mVillage').value.trim(),
          occupation: $('mOcc').value.trim(),
          accountType: finalType,
          photo: photoData || '',
          registrationDate: new Date().toISOString(),
          password: pass
        };
        DB.members.push(m);
        saveDB();
        toast('Member registered successfully!', 'success');

        // show credentials in offline modal
        openDocModal('Member Registered', `
          ${docHeaderHTML('MEMBER CREDENTIALS')}
          <div class="doc">
            <div class="kv"><b>Account Number</b><span>${m.accountNumber}</span></div>
            <div class="kv"><b>Name</b><span>${m.firstName} ${m.lastName}</span></div>
            <div class="kv"><b>Password</b><span><b>${m.password}</b></span></div>
            <div style="margin-top:16px" class="note"><b>Please note down these credentials for the member.</b></div>
          </div>
        `);

        // reset
        e.target.reset();
        $('mPhotoPreview').textContent='No photo';
        $('mTypeOtherWrap').classList.add('hidden');
      };

      if(file){
        const r = new FileReader();
        r.onload = (ev)=>done(ev.target.result);
        r.readAsDataURL(file);
      }else done('');
    }

    function renderMembersTable(){
      const q = ($('memberSearch')?.value || '').toLowerCase().trim();
      let rows = DB.members;

      // Member portal: only show self
      if(currentUser?.role==='member'){
        rows = DB.members.filter(m=>m.id===currentUser.memberId);
      } else {
        // Sort alphabetically by first name
        rows.sort((a, b) => a.firstName.localeCompare(b.firstName));
      }

      if(q){
        rows = rows.filter(m=>{
          const txt = (m.accountNumber+' '+m.firstName+' '+m.lastName+' '+m.phone).toLowerCase();
          return txt.includes(q);
        });
      }

      const body = $('membersBody');
      if(rows.length===0){
        body.innerHTML = `<tr><td colspan="6" style="text-align:center">No members found</td></tr>`;
        return;
      }

      body.innerHTML = rows.map(m=>{
        const sav = calcMemberSavings(m.id);
        const actions = currentUser.role==='admin'
          ? `<button class="btn small" onclick="viewMember('${m.id}')">View</button>
             <button class="btn info small" onclick="editMember('${m.id}')">Edit</button>
             <button class="btn danger small" onclick="deleteMember('${m.id}')">Delete</button>`
          : `<button class="btn small" onclick="viewMember('${m.id}')">View</button>`;
        return `
          <tr>
            <td>${m.accountNumber}</td>
            <td>${m.firstName} ${m.lastName}</td>
            <td>${m.phone}</td>
            <td>${m.accountType}</td>
            <td>${money(sav)}</td>
            <td class="noPrint">${actions}</td>
          </tr>
        `;
      }).join('');
    }

    function viewMember(mid){
      const m = DB.members.find(x=>x.id===mid);
      if(!m) return;

      const sav = calcMemberSavings(mid);
      const shares = calcMemberShares(mid);
      const shareValue = shares * DB.settings.sharePrice;
      const tx = DB.transactions.filter(t=>t.memberId===mid).sort((a,b)=>new Date(a.date)-new Date(b.date));
      const txTable = tx.length ? `
        <div class="tableWrap" style="margin-top:10px">
          <table style="min-width:720px">
            <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Mode</th></tr></thead>
            <tbody>
              ${tx.map(t=>`
                <tr>
                  <td>${formatDate(t.date)}</td>
                  <td>${t.type}${t.description?': '+t.description:''}</td>
                  <td>${money(t.amount)}</td>
                  <td>${t.paymentMode||'N/A'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>` : `<div class="note" style="margin-top:10px">No transactions found</div>`;

      // include password requested
      openDocModal('Member Details', `
        ${docHeaderHTML('MEMBER DETAILS')}
        <div class="doc">
          <div class="docGrid">
            <div>
              ${m.photo ? `<img src="${m.photo}" style="max-width:100%;border-radius:12px;border:1px solid #e5e7eb"/>`
                        : `<div style="padding:18px;border-radius:12px;background:#f3f4f6;text-align:center;border:1px solid #e5e7eb"><b>No Photo</b></div>`}
            </div>
            <div>
              <div class="kv"><b>Account Number</b><span>${m.accountNumber}</span></div>
              <div class="kv"><b>Name</b><span>${m.firstName} ${m.lastName}</span></div>
              <div class="kv"><b>Phone</b><span>${m.phone}</span></div>
              <div class="kv"><b>Email</b><span>${m.email||'N/A'}</span></div>
              <div class="kv"><b>Account Type</b><span>${m.accountType}</span></div>
              <div class="kv"><b>Registration Date</b><span>${formatDate(m.registrationDate)}</span></div>
              <div class="kv"><b>Member Password</b><span><b>${m.password}</b></span></div>
            </div>
          </div>

          <div style="margin-top:12px">
            <div class="kv"><b>Total Savings</b><span><b>${money(sav)}</b></span></div>
            <div class="kv"><b>Total Shares</b><span><b>${shares} (${money(shareValue)})</b></span></div>
          </div>

          <div style="margin-top:14px">
            <b>Transaction History</b>
            ${txTable}
          </div>
        </div>
      `);
    }
    
    function editMember(mid) {
      const m = DB.members.find(x=>x.id===mid);
      if(!m) return;
      
      $('editMemberId').value = m.id;
      $('editFirst').value = m.firstName;
      $('editLast').value = m.lastName;
      $('editDob').value = m.dob;
      $('editGender').value = m.gender;
      $('editNin').value = m.nin;
      $('editNat').value = m.nationality;
      $('editPhone').value = m.phone;
      $('editEmail').value = m.email || '';
      $('editDistrict').value = m.district;
      $('editVillage').value = m.village;
      $('editOcc').value = m.occupation || '';
      $('editType').value = ['Individual Account', 'Group Account', 'Institutional Account', 'Junior Account', 'Business Account'].includes(m.accountType) ? m.accountType : 'Other';
      $('editTypeOther').value = !['Individual Account', 'Group Account', 'Institutional Account', 'Junior Account', 'Business Account'].includes(m.accountType) ? m.accountType : '';
      $('editAccNum').value = m.accountNumber;
      
      // Show other type field if needed
      toggleOther('editType', 'editTypeOtherWrap');
      
      // Display current photo
      if(m.photo) {
        $('editPhotoPreview').innerHTML = `<img src="${m.photo}" style="max-width:100%;max-height:220px;border-radius:12px"/>`;
      } else {
        $('editPhotoPreview').textContent = 'No photo';
      }
      
      $('memberEditModal').style.display = 'block';
    }
    
    function updateMember(e) {
      e.preventDefault();
      
      const mid = $('editMemberId').value;
      const m = DB.members.find(x=>x.id===mid);
      if(!m) return;
      
      const newAccNum = $('editAccNum').value.trim();
      // Check if account number is already used by another member
      if(newAccNum !== m.accountNumber && DB.members.some(mem => mem.id !== mid && mem.accountNumber === newAccNum)) {
        toast('This account number is already used by another member', 'error');
        return;
      }
      
      let accType = $('editType').value;
      if(accType === 'Other') {
        accType = $('editTypeOther').value.trim();
        if(!accType) {
          toast('Please specify the account type', 'error');
          return;
        }
      }
      
      // Update member details
      m.firstName = $('editFirst').value.trim();
      m.lastName = $('editLast').value.trim();
      m.dob = $('editDob').value;
      m.gender = $('editGender').value;
      m.nin = $('editNin').value.trim();
      m.nationality = $('editNat').value.trim();
      m.phone = $('editPhone').value.trim();
      m.email = $('editEmail').value.trim();
      m.district = $('editDistrict').value.trim();
      m.village = $('editVillage').value.trim();
      m.occupation = $('editOcc').value.trim();
      m.accountType = accType;
      m.accountNumber = newAccNum;
      
      // Update photo if new one is provided
      const file = $('editPhoto').files[0];
      if(file) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          m.photo = ev.target.result;
          finishUpdate();
        };
        reader.readAsDataURL(file);
      } else {
        finishUpdate();
      }
      
      function finishUpdate() {
        saveDB();
        toast('Member updated successfully', 'success');
        closeModal('memberEditModal');
        renderMembersTable();
        if(currentUser.memberId === mid) {
          // Update current user name if they edited themselves
          currentUser.name = m.firstName + ' ' + m.lastName;
          renderShell();
        }
      }
    }

    function deleteMember(mid){
      if(!confirm('Delete member and all associated transactions/loans? This cannot be undone.')) return;
      DB.members = DB.members.filter(m=>m.id!==mid);
      DB.transactions = DB.transactions.filter(t=>t.memberId!==mid);
      DB.loans = DB.loans.filter(l=> l.memberId!==mid && l.guarantor1Id!==mid && l.guarantor2Id!==mid);
      saveDB();
      renderMembersTable();
      renderDashboard();
      toast('Member deleted', 'success');
    }

    // -----------------------------
    // Transactions
    // -----------------------------
    function populateMemberSelects(){
      const sel = $('tMember');
      const list = currentUser.role==='member' ? DB.members.filter(m=>m.id===currentUser.memberId) : DB.members;
      
      // Sort alphabetically by first name for better usability
      list.sort((a, b) => a.firstName.localeCompare(b.firstName));
      
      sel.innerHTML = `<option value="">Choose Member</option>` + list.map(m=>`<option value="${m.id}">${m.accountNumber} - ${m.firstName} ${m.lastName}</option>`).join('');
    }
    function renderSelectedMemberSummary(){
      const mid = $('tMember')?.value;
      const box = $('selectedMemberBox');
      if(!mid){ box.classList.add('hidden'); box.innerHTML=''; return; }
      const m = DB.members.find(x=>x.id===mid);
      if(!m) return;
      const sav = calcMemberSavings(mid);
      box.classList.remove('hidden');
      box.innerHTML = `<b>${m.firstName} ${m.lastName}</b> (${m.accountNumber}) • Phone: ${m.phone} • Savings: <b>${money(sav)}</b>`;
    }
    
    function toggleTransactionType() {
      const type = $('tType').value;
      const shareFields = $('shareFields');
      const otherWrap = $('tOtherWrap');
      
      // Hide both initially
      shareFields.classList.add('hidden');
      otherWrap.classList.add('hidden');
      
      // Show appropriate fields based on type
      if(type === 'Share Purchase' || type === 'Share Selling') {
        shareFields.classList.remove('hidden');
        calculateShareAmount();
      } else if(type === 'Other Sacco Business') {
        otherWrap.classList.remove('hidden');
      }
      
      // Update Share Cost field with current price from settings when Share Purchase selected
      if(type === 'Share Purchase') {
        $('tShareCost').value = DB.settings.sharePrice || 10000;
        calculateShareAmount();
      }
      
      // Auto-calculate commissioning fee or development fund if applicable
      if(type === 'Commissioning Fee') {
        const rate = safeParseNumber(DB.settings.commissioningFeeRate || 0.5);
        // You might want to calculate this based on something, or just let user input
      }
    }
    
    function calculateShareAmount() {
      const shares = safeParseNumber($('tShares').value);
      const costPerShare = safeParseNumber($('tShareCost').value);
      const total = shares * costPerShare;
      
      $('tShareTotal').textContent = money(total);
      $('tAmount').value = total;
    }
    
    function renderPaymentFields(){
      const mode = $('tMode').value;
      $('bankFields').classList.toggle('hidden', mode!=='Bank');
      $('mmFields').classList.toggle('hidden', mode!=='Mobile Money');
    }

    function recordTransaction(e){
      e.preventDefault();
      const memberId = $('tMember').value;
      const type = $('tType').value;
      const amount = safeParseNumber($('tAmount').value);
      if(!memberId || !type) { toast('Please fill all required fields', 'error'); return; }

      // Validations based on transaction type
      if(type==='Withdrawal'){
        const bal = calcMemberSavings(memberId);
        if(amount > bal){
          toast('Withdrawal amount exceeds member savings balance', 'error');
          return;
        }
      }
      
      if(type==='Other Sacco Business'){
        const desc = $('tOther').value.trim();
        if(!desc){ toast('Please describe the Sacco business', 'error'); return; }
      }
      
      if(type === 'Deposit Sacco Cash Balance in Bank Account') {
        // Check if there's enough cash in the cashier pocket
        const totals = calcTotals();
        if(amount > totals.cashInCashierPocket) {
          toast('Deposit amount exceeds cash available in cashier pocket', 'error');
          return;
        }
      }

      const tx = {
        id: id(),
        memberId,
        type,
        description: (type==='Other Sacco Business') ? $('tOther').value.trim() : '',
        amount,
        paymentMode: $('tMode').value,
        bankName: $('tMode').value==='Bank' ? $('tBank').value : '',
        bankAccount: $('tMode').value==='Bank' ? $('tBankAcc').value.trim() : '',
        mobileProvider: $('tMode').value==='Mobile Money' ? $('tMMProv').value : '',
        mobileNumber: $('tMode').value==='Mobile Money' ? $('tMMPhone').value.trim() : '',
        date: $('tDate').value,
        notes: $('tNotes').value.trim(),
        timestamp: new Date().toISOString()
      };
      
      // Add share-specific fields
      if(type === 'Share Purchase' || type === 'Share Selling') {
        tx.shares = safeParseNumber($('tShares').value);
        tx.shareCost = safeParseNumber($('tShareCost').value);
        
        // Validate share transactions
        if(type === 'Share Selling') {
          const currentShares = calcMemberShares(memberId);
          if(tx.shares > currentShares) {
            toast('Member does not have enough shares to sell', 'error');
            return;
          }
        }
      }
      
      DB.transactions.push(tx);
      saveDB();

      toast('Transaction recorded successfully!', 'success');
      e.target.reset();
      $('tDate').value = todayISO();
      $('tOtherWrap').classList.add('hidden');
      $('bankFields').classList.add('hidden');
      $('mmFields').classList.add('hidden');
      $('shareFields').classList.add('hidden');
      $('selectedMemberBox').classList.add('hidden');

      renderTxTable();
      renderDashboard();
      openReceipt(tx.id);
    }

    function renderTxTable(){
      let rows = [...DB.transactions].sort((a,b)=> (new Date(b.date)-new Date(a.date)) || (new Date(b.timestamp||0)-new Date(a.timestamp||0)));

      // Member portal filter
      if(currentUser.role==='member'){
        rows = rows.filter(t=>t.memberId===currentUser.memberId);
      }

      const body = $('txBody');
      if(rows.length===0){
        body.innerHTML = `<tr><td colspan="6" style="text-align:center">No transactions</td></tr>`;
        return;
      }

      body.innerHTML = rows.map(t=>{
        const acts = currentUser.role==='admin'
          ? `<button class="btn small" onclick="openReceipt('${t.id}')">Receipt</button>
             <button class="btn danger small" onclick="deleteTx('${t.id}')">Delete</button>`
          : `<button class="btn small" onclick="openReceipt('${t.id}')">Receipt</button>`;
        return `
          <tr>
            <td>${formatDate(t.date)}</td>
            <td>${memberName(t.memberId)}</td>
            <td>${t.type}${t.description?': '+t.description:''}</td>
            <td>${money(t.amount)}</td>
            <td>${t.paymentMode||'N/A'}</td>
            <td class="noPrint">${acts}</td>
          </tr>
        `;
      }).join('');
    }

    function deleteTx(tid){
      if(!confirm('Delete this transaction? This cannot be undone.')) return;
      DB.transactions = DB.transactions.filter(t=>t.id!==tid);
      saveDB();
      renderTxTable();
      renderDashboard();
      toast('Transaction deleted', 'success');
    }

    function openReceipt(tid){
      const t = DB.transactions.find(x=>x.id===tid);
      if(!t) return;
      const m = DB.members.find(x=>x.id===t.memberId);
      if(!m) return;
      const receiptNo = 'REC-' + tid.split('-')[0];
      const words = numberToWords(t.amount);
      
      let shareDetails = '';
      if(t.type === 'Share Purchase' || t.type === 'Share Selling') {
        shareDetails = `
          <div class="kv"><b>Number of Shares</b><span>${t.shares || 0}</span></div>
          <div class="kv"><b>Price Per Share</b><span>${money(t.shareCost || 0)}</span></div>
        `;
      }

      openDocModal('Transaction Receipt', `
        ${docHeaderHTML('OFFICIAL RECEIPT')}
        <div class="doc">
          <div class="kv"><b>Receipt No</b><span>${receiptNo}</span></div>
          <div class="kv"><b>Date</b><span>${formatDate(t.date)}</span></div>
          <div class="kv"><b>Member</b><span>${m.firstName} ${m.lastName}</span></div>
          <div class="kv"><b>Account No</b><span>${m.accountNumber}</span></div>
          <div class="kv"><b>Transaction Type</b><span>${t.type}${t.description?': '+t.description:''}</span></div>
          ${shareDetails}
          <div class="kv"><b>Amount</b><span><b>${money(t.amount)}</b></span></div>
          <div class="kv"><b>Amount in Words</b><span>${words} Uganda Shillings</span></div>
          <div class="kv"><b>Payment Mode</b><span>${t.paymentMode||'N/A'}</span></div>

          ${t.paymentMode==='Bank' ? `
            <div class="kv"><b>Bank Name</b><span>${t.bankName||'N/A'}</span></div>
            <div class="kv"><b>Account Number</b><span>${t.bankAccount||'N/A'}</span></div>` : ''}

          ${t.paymentMode==='Mobile Money' ? `
            <div class="kv"><b>Mobile Provider</b><span>${t.mobileProvider||'N/A'}</span></div>
            <div class="kv"><b>Phone Number</b><span>${t.mobileNumber||'N/A'}</span></div>` : ''}

          ${t.notes ? `<div class="kv"><b>Notes</b><span>${t.notes}</span></div>` : ''}

          <div style="margin-top:26px;text-align:center">
            <b>Thank you for your transaction!</b>
            <div style="margin-top:34px">
              <span style="border-top:1px dashed #111827; padding-top:6px; display:inline-block; min-width:260px">Authorized Signature</span>
            </div>
          </div>
        </div>
      `);
    }

    // -----------------------------
    // Loans
    // -----------------------------
    function populateLoanSelects(){
      const list = currentUser.role==='member' ? DB.members.filter(m=>m.id===currentUser.memberId) : DB.members;
      
      // Sort alphabetically by first name
      list.sort((a, b) => a.firstName.localeCompare(b.firstName));

      $('lApplicant').innerHTML = `<option value="">Choose Member</option>` + list.map(m=>`<option value="${m.id}">${m.accountNumber} - ${m.firstName} ${m.lastName}</option>`).join('');

      // guarantors: in member portal still allow selecting guarantors from all members (your choice)
      const guarantorsList = [...DB.members].sort((a, b) => a.firstName.localeCompare(b.firstName));
      
      $('g1').innerHTML = `<option value="">Choose Guarantor</option>` + guarantorsList.map(m=>`<option value="${m.id}">${m.accountNumber} - ${m.firstName} ${m.lastName}</option>`).join('');
      $('g2').innerHTML = `<option value="">Choose Guarantor</option>` + guarantorsList.map(m=>`<option value="${m.id}">${m.accountNumber} - ${m.firstName} ${m.lastName}</option>`).join('');
    }

    function durationToMonths(dur, type){
      const d = safeParseNumber(dur);
      if(!d) return 0;
      if(type==='Days') return d/30;
      if(type==='Weeks') return d/4;
      if(type==='Years') return d*12;
      return d; // Months
    }

    function calcDueDate(dur, type){
      const due = new Date();
      const d = safeParseNumber(dur);
      if(type==='Days') due.setDate(due.getDate()+d);
      if(type==='Weeks') due.setDate(due.getDate()+(d*7));
      if(type==='Months') due.setMonth(due.getMonth()+d);
      if(type==='Years') due.setFullYear(due.getFullYear()+d);
      return due;
    }
    
    function setManualDueDate() {
      const manualDate = $('lDueManual').value;
      if(manualDate) {
        $('lDue').value = manualDate;
      } else {
        // Revert to auto-calculated date
        updateLoanCalcAndGuarantors();
      }
    }

    function updateLoanCalcAndGuarantors(){
      const amt = safeParseNumber($('lAmount').value);
      const dur = safeParseNumber($('lDur').value);
      const dType = $('lDurType').value;
      const rate = safeParseNumber($('lRate').value);
      const surcharge = safeParseNumber($('lSurcharge').value);
      const months = durationToMonths(dur, dType);
      const interest = amt * (rate/100) * months;
      const procRate = safeParseNumber(DB.settings.loanProcessingFeeRate || 1);
      const commissionRate = safeParseNumber(DB.settings.commissioningFeeRate || 0.5);
      const devFundRate = safeParseNumber(DB.settings.developmentFundRate || 0.5);
      
      const procFee = (amt * procRate) / 100;
      const commissionFee = (amt * commissionRate) / 100;
      const devFund = (amt * devFundRate) / 100;
      const surchargeAmt = (amt * surcharge) / 100;
      
      const total = amt + interest;
      
      $('lcP').textContent = money(amt);
      $('lcI').textContent = money(interest);
      $('lcF').textContent = money(procFee);
      $('lcC').textContent = money(commissionFee);
      $('lcD').textContent = money(devFund);
      $('lcS').textContent = money(surchargeAmt);
      $('lcT').textContent = money(total);

      // Only auto-update due date if manual date is not set
      if(!$('lDueManual').value) {
        const due = (amt && dur) ? calcDueDate(dur, dType) : null;
        $('lDue').value = due ? due.toISOString().split('T')[0] : '';
      }

      checkGuarantorEligibility();
      calculateInstallments();
    }
    
    function toggleInstallmentOptions() {
      const installmentOptions = $('installmentOptions');
      if($('lInstallment').checked) {
        installmentOptions.classList.remove('hidden');
        calculateInstallments();
      } else {
        installmentOptions.classList.add('hidden');
      }
    }
    
    function calculateInstallments() {
      if(!$('lInstallment').checked) return;
      
      const amt = safeParseNumber($('lAmount').value);
      const interest = safeParseNumber($('lcI').textContent.replace('UGX', '').replace(/,/g, ''));
      const total = amt + interest;
      const installments = safeParseNumber($('lInstallmentCount').value);
      
      if(total && installments) {
        const amountPerInstallment = total / installments;
        $('lInstallmentAmount').value = money(amountPerInstallment);
      } else {
        $('lInstallmentAmount').value = money(0);
      }
    }

    function checkGuarantorEligibility(){
      const amt = safeParseNumber($('lAmount').value);
      const applicantId = $('lApplicant').value;
      const g1 = $('g1').value;
      const g2 = $('g2').value;

      if(g1 && (g1===applicantId || g1===g2)){
        toast('A member cannot be both applicant and guarantor (or guarantor duplicated)', 'error');
        $('g1').value='';
      }
      if(g2 && (g2===applicantId || g2===g1)){
        toast('A member cannot be both applicant and guarantor (or guarantor duplicated)', 'error');
        $('g2').value='';
      }

      const aSav = applicantId ? calcMemberSavings(applicantId) : 0;
      const g1Sav = $('g1').value ? calcMemberSavings($('g1').value) : 0;
      const g2Sav = $('g2').value ? calcMemberSavings($('g2').value) : 0;

      $('g1Sav').value = g1Sav ? money(g1Sav) : '';
      $('g2Sav').value = g2Sav ? money(g2Sav) : '';

      const combined = aSav + g1Sav + g2Sav;
      const warn = (amt>0 && $('g1').value && $('g2').value && combined < amt);
      $('gWarn').classList.toggle('hidden', !warn);
    }

    function applyForLoan(e){
      e.preventDefault();

      const applicantId = $('lApplicant').value;
      let category = $('lCategory').value;
      const amount = safeParseNumber($('lAmount').value);
      const dur = safeParseNumber($('lDur').value);
      const dType = $('lDurType').value;
      const rate = safeParseNumber($('lRate').value);
      const surchargeRate = safeParseNumber($('lSurcharge').value);
      const g1 = $('g1').value;
      const g2 = $('g2').value;
      const useInstallments = $('lInstallment').checked;

      if(category==='Other'){
        category = $('lCategoryOther').value.trim();
        if(!category){ toast('Please specify the loan category', 'error'); return; }
      }

      const months = durationToMonths(dur, dType);
      const interestAmount = amount * (rate/100) * months;
      const procRate = safeParseNumber(DB.settings.loanProcessingFeeRate || 1);
      const processingFee = (amount * procRate) / 100;
      const commissionRate = safeParseNumber(DB.settings.commissioningFeeRate || 0.5);
      const commissionFee = (amount * commissionRate) / 100;
      const devFundRate = safeParseNumber(DB.settings.developmentFundRate || 0.5);
      const devFund = (amount * devFundRate) / 100;
      const surchargeAmount = (amount * surchargeRate) / 100;
      
      // Get due date - either manual or calculated
      let dueDate;
      if($('lDueManual').value) {
        dueDate = new Date($('lDueManual').value);
      } else {
        dueDate = calcDueDate(dur, dType);
      }

      // savings coverage warning
      const aSav = calcMemberSavings(applicantId);
      const g1Sav = calcMemberSavings(g1);
      const g2Sav = calcMemberSavings(g2);
      const combined = aSav+g1Sav+g2Sav;
      if(combined < amount){
        if(!confirm('Guarantor coverage is insufficient. Submit anyway?')) return;
      }

      const loan = {
        id: id(),
        memberId: applicantId,
        category,
        amount,
        interestRate: rate,
        interestAmount,
        processingFeeRate: procRate,
        processingFee,
        commissioningFeeRate: commissionRate,
        commissionFee,
        developmentFundRate: devFundRate,
        developmentFund: devFund,
        surchargeRate: surchargeRate,
        surchargeAmount,
        duration: dur,
        durationType: dType,
        dueDate: dueDate.toISOString(),
        applicationDate: new Date().toISOString(),
        purpose: $('lPurpose').value.trim(),
        guarantor1Id: g1,
        guarantor2Id: g2,
        status: 'Pending',
        approvalDate: null,
        rejectionDate: null,
        rejectionReason: null,
        completionDate: null,
        installments: useInstallments ? {
          enabled: true,
          count: safeParseNumber($('lInstallmentCount').value),
          frequency: $('lInstallmentFreq').value,
          amountPerInstallment: safeParseNumber($('lInstallmentAmount').value.replace('UGX', '').replace(/,/g, '')),
          nextPaymentDate: null,
          paymentsMade: 0
        } : null
      };
      DB.loans.push(loan);

      // auto record loan application fee tx
      const appFee = safeParseNumber(DB.settings.loanApplicationFee || 20000);
      DB.transactions.push({
        id: id(),
        memberId: applicantId,
        type: 'Loan Application Fee',
        amount: appFee,
        paymentMode: 'Cash',
        date: todayISO(),
        notes: `Loan application fee for ${category}`,
        timestamp: new Date().toISOString(),
        loanId: loan.id
      });

      saveDB();
      toast('Loan application submitted successfully!', 'success');

      e.target.reset();
      $('lCategoryOtherWrap').classList.add('hidden');
      $('gWarn').classList.add('hidden');
      $('lDue').value='';
      $('lDueManual').value='';
      $('lcP').textContent='UGX 0';
      $('lcI').textContent='UGX 0';
      $('lcF').textContent='UGX 0';
      $('lcC').textContent='UGX 0';
      $('lcD').textContent='UGX 0';
      $('lcS').textContent='UGX 0';
      $('lcT').textContent='UGX 0';
      $('installmentOptions').classList.add('hidden');

      renderLoansTable();
      renderDashboard();
      refreshOverdueDot();
    }

    function isOverdue(loan){
      if(!loan || (loan.status!=='Approved')) return false;
      const due = new Date(loan.dueDate);
      const now = new Date();
      // overdue if now date is after due date (ignore time)
      const n = new Date(now.toISOString().split('T')[0]);
      const d = new Date(due.toISOString().split('T')[0]);
      return n > d;
    }

    function refreshOverdueDot(){
      // any overdue approved loan not completed
      const overdue = DB.loans.some(l => l.status==='Approved' && isOverdue(l));
      const dot = document.querySelector('#dot_overdueLoans');
      if(dot){
        dot.className = 'dot' + (overdue ? ' red' : '');
      }
    }

    function setLoanTab(status){
      loanTab = status;
      ['pending','approved','rejected','completed'].forEach(k=>{
        $('loanTab_'+k).classList.remove('active');
      });
      const map = {Pending:'pending', Approved:'approved', Rejected:'rejected', Completed:'completed'};
      $('loanTab_'+map[status]).classList.add('active');
      renderLoansTable();
    }

    function renderLoansTable(){
      refreshOverdueDot();

      let rows = DB.loans;

      // Member portal filter
      if(currentUser.role==='member'){
        rows = rows.filter(l => l.memberId === currentUser.memberId);
      }

      rows = rows.filter(l=>l.status===loanTab)
                 .sort((a,b)=>new Date(b.applicationDate)-new Date(a.applicationDate));

      const body = $('loansBody');
      if(rows.length===0){
        body.innerHTML = `<tr><td colspan="7" style="text-align:center">No ${loanTab.toLowerCase()} loans</td></tr>`;
        return;
      }

      body.innerHTML = rows.map(l=>{
        const overdueBadge = (l.status==='Approved' && isOverdue(l)) ? ` <span class="badge danger">Overdue</span>` : '';
        const statusBadge =
          l.status==='Pending' ? `<span class="badge warn">Pending</span>` :
          l.status==='Approved' ? `<span class="badge ok">Approved</span>` :
          l.status==='Rejected' ? `<span class="badge danger">Rejected</span>` :
          `<span class="badge ok">Completed</span>`;

        let acts = `<button class="btn small" onclick="viewLoan('${l.id}')">View</button>`;
        if(currentUser.role==='admin'){
          if(l.status==='Pending'){
            acts += ` <button class="btn success small" onclick="approveLoan('${l.id}')">Approve</button>
                      <button class="btn danger small" onclick="rejectLoan('${l.id}')">Reject</button>`;
          }
          if(l.status==='Approved'){
            acts += ` <button class="btn info small" onclick="openLoanPaymentModal('${l.id}')">Payment</button>
                      <button class="btn success small" onclick="completeLoan('${l.id}')">Mark Completed</button>`;
          }
        }

        const shownDate = l.applicationDate || '';
        return `
          <tr>
            <td>${formatDate(shownDate)}</td>
            <td>${memberName(l.memberId)}</td>
            <td>${l.category}</td>
            <td>${money(l.amount)}</td>
            <td>${statusBadge}${overdueBadge}</td>
            <td>${l.dueDate ? formatDate(l.dueDate) : 'N/A'}</td>
            <td class="noPrint">${acts}</td>
          </tr>
        `;
      }).join('');
    }

    function viewLoan(loanId){
      const l = DB.loans.find(x=>x.id===loanId);
      if(!l) return;
      const applicant = DB.members.find(m=>m.id===l.memberId);
      const g1 = DB.members.find(m=>m.id===l.guarantor1Id);
      const g2 = DB.members.find(m=>m.id===l.guarantor2Id);

      const statusBox =
        l.status==='Pending' ? `<div class="badge warn">Pending</div>` :
        l.status==='Approved' ? `<div class="badge ok">Approved</div>` :
        l.status==='Rejected' ? `<div class="badge danger">Rejected</div>` :
        `<div class="badge ok">Completed</div>`;

      const overdue = (l.status==='Approved' && isOverdue(l)) ? `<div class="badge danger" style="margin-left:8px">Overdue</div>` : '';
      
      // Installment information if applicable
      let installmentInfo = '';
      if(l.installments && l.installments.enabled) {
        installmentInfo = `
          <div style="margin-top:12px">
            <b>Installment Plan</b>
            <div class="kv"><b>Number of Installments</b><span>${l.installments.count}</span></div>
            <div class="kv"><b>Frequency</b><span>${l.installments.frequency}</span></div>
            <div class="kv"><b>Amount per Installment</b><span>${money(l.installments.amountPerInstallment)}</span></div>
            <div class="kv"><b>Payments Made</b><span>${l.installments.paymentsMade || 0} of ${l.installments.count}</span></div>
            ${l.installments.nextPaymentDate ? `<div class="kv"><b>Next Payment Due</b><span>${formatDate(l.installments.nextPaymentDate)}</span></div>` : ''}
          </div>
        `;
      }

      openDocModal('Loan Details', `
        ${docHeaderHTML('LOAN DETAILS')}
        <div class="doc">
          <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:10px">
            ${statusBox}${overdue}
            ${l.status==='Approved' ? `<span class="badge">Approved on: <b>${formatDate(l.approvalDate)}</b></span>` : ''}
            ${l.status==='Rejected' ? `<span class="badge danger">Reason: <b>${l.rejectionReason||'N/A'}</b></span>` : ''}
            ${l.status==='Completed' ? `<span class="badge ok">Completed on: <b>${formatDate(l.completionDate)}</b></span>` : ''}
          </div>

          <div class="docGrid">
            <div>
              <b>Applicant</b>
              <div class="kv"><b>Name</b><span>${applicant? applicant.firstName+' '+applicant.lastName:'N/A'}</span></div>
              <div class="kv"><b>Account No</b><span>${applicant? applicant.accountNumber:'N/A'}</span></div>
              <div class="kv"><b>Phone</b><span>${applicant? applicant.phone:'N/A'}</span></div>
              <div class="kv"><b>Total Savings</b><span>${money(calcMemberSavings(l.memberId))}</span></div>
            </div>
            <div>
              <b>Loan</b>
              <div class="kv"><b>Category</b><span>${l.category}</span></div>
              <div class="kv"><b>Applied</b><span>${formatDate(l.applicationDate)}</span></div>
              <div class="kv"><b>Amount</b><span>${money(l.amount)}</span></div>
              <div class="kv"><b>Duration</b><span>${l.duration} ${l.durationType}</span></div>
              <div class="kv"><b>Due Date</b><span>${formatDate(l.dueDate)}</span></div>
            </div>
          </div>

          <div style="margin-top:12px">
            <b>Financial Details</b>
            <div class="kv"><b>Interest Rate</b><span>${l.interestRate}%</span></div>
            <div class="kv"><b>Interest Amount</b><span>${money(l.interestAmount)}</span></div>
            <div class="kv"><b>Processing Fee Rate</b><span>${l.processingFeeRate}%</span></div>
            <div class="kv"><b>Processing Fee</b><span>${money(l.processingFee)}</span></div>
            ${l.commissionFee ? `<div class="kv"><b>Commissioning Fee</b><span>${money(l.commissionFee)} (${l.commissioningFeeRate}%)</span></div>` : ''}
            ${l.developmentFund ? `<div class="kv"><b>Development Fund</b><span>${money(l.developmentFund)} (${l.developmentFundRate}%)</span></div>` : ''}
            ${l.surchargeRate > 0 ? `<div class="kv"><b>Overdue Surcharge</b><span>${l.surchargeRate}% (${money(l.surchargeAmount)} if overdue)</span></div>` : ''}
            <div class="kv"><b>Total Repayment</b><span><b>${money(l.amount + l.interestAmount)}</b></span></div>
          </div>
          
          ${installmentInfo}

          <div class="docGrid" style="margin-top:12px">
            <div>
              <b>First Guarantor</b>
              ${g1 ? `
                <div class="kv"><b>Name</b><span>${g1.firstName} ${g1.lastName}</span></div>
                <div class="kv"><b>Account No</b><span>${g1.accountNumber}</span></div>
                <div class="kv"><b>Phone</b><span>${g1.phone}</span></div>
                <div class="kv"><b>Total Savings</b><span>${money(calcMemberSavings(g1.id))}</span></div>` : `<div class="note">No guarantor selected</div>`}
            </div>
            <div>
              <b>Second Guarantor</b>
              ${g2 ? `
                <div class="kv"><b>Name</b><span>${g2.firstName} ${g2.lastName}</span></div>
                <div class="kv"><b>Account No</b><span>${g2.accountNumber}</span></div>
                <div class="kv"><b>Phone</b><span>${g2.phone}</span></div>
                <div class="kv"><b>Total Savings</b><span>${money(calcMemberSavings(g2.id))}</span></div>` : `<div class="note">No guarantor selected</div>`}
            </div>
          </div>

          <div style="margin-top:12px">
            <b>Purpose</b>
            <div style="margin-top:6px">${escapeHTML(l.purpose||'')}</div>
          </div>
        </div>
      `);
    }
    
    function openLoanPaymentModal(loanId) {
      const loan = DB.loans.find(l => l.id === loanId);
      if(!loan || loan.status !== 'Approved') {
        toast('Loan must be approved to record payments', 'error');
        return;
      }
      
      $('paymentLoanId').value = loanId;
      $('paymentDate').value = todayISO();
      
      // Calculate remaining amount
      const totalDue = loan.amount + loan.interestAmount;
      let totalPaid = 0;
      
      // Find previous payments for this loan
      const payments = DB.loanPayments.filter(p => p.loanId === loanId);
      payments.forEach(p => {
        totalPaid += p.amount;
      });
      
      const remainingAmount = totalDue - totalPaid;
      
      // Populate payment summary
      $('loanPaymentSummary').innerHTML = `
        <div style="margin-bottom:8px"><b>Member:</b> ${memberName(loan.memberId)}</div>
        <div><b>Total Due:</b> ${money(totalDue)}</div>
        <div><b>Already Paid:</b> ${money(totalPaid)}</div>
        <div><b>Remaining Amount:</b> ${money(remainingAmount)}</div>
      `;
      
      // Set default payment amount to remaining balance for full payment
      $('paymentAmount').value = remainingAmount;
      
      // Show modal
      $('loanPaymentModal').style.display = 'block';
    }
    
    function togglePaymentOptions() {
      const paymentType = $('paymentType').value;
      const loan = DB.loans.find(l => l.id === $('paymentLoanId').value);
      if(!loan) return;
      
      // Find previous payments
      let totalPaid = 0;
      const payments = DB.loanPayments.filter(p => p.loanId === loan.id);
      payments.forEach(p => {
        totalPaid += p.amount;
      });
      
      const remainingPrincipal = loan.amount - totalPaid;
      const remainingInterest = loan.interestAmount;
      const remainingTotal = loan.amount + loan.interestAmount - totalPaid;
      
      switch(paymentType) {
        case 'full':
          $('paymentAmount').value = remainingTotal;
          break;
        case 'installment':
          if(loan.installments && loan.installments.enabled) {
            $('paymentAmount').value = loan.installments.amountPerInstallment;
          } else {
            $('paymentAmount').value = remainingTotal / 2; // Default to half if no installment plan
          }
          break;
        case 'interest':
          $('paymentAmount').value = remainingInterest;
          break;
        case 'principal':
          $('paymentAmount').value = remainingPrincipal;
          break;
      }
    }
    
    function recordLoanPayment(e) {
      e.preventDefault();
      
      const loanId = $('paymentLoanId').value;
      const loan = DB.loans.find(l => l.id === loanId);
      if(!loan || loan.status !== 'Approved') {
        toast('Loan must be approved to record payments', 'error');
        return;
      }
      
      const paymentAmount = safeParseNumber($('paymentAmount').value);
      const paymentType = $('paymentType').value;
      const paymentDate = $('paymentDate').value;
      const paymentMethod = $('paymentMethod').value;
      const notes = $('paymentNotes').value;
      
      // Calculate remaining amount
      const totalDue = loan.amount + loan.interestAmount;
      let totalPaid = 0;
      
      // Find previous payments
      const payments = DB.loanPayments.filter(p => p.loanId === loanId);
      payments.forEach(p => {
        totalPaid += p.amount;
      });
      
      const remainingAmount = totalDue - totalPaid;
      
      // Validate payment
      if(paymentAmount <= 0) {
        toast('Payment amount must be greater than zero', 'error');
        return;
      }
      
      if(paymentAmount > remainingAmount) {
        toast('Payment amount cannot exceed remaining balance', 'error');
        return;
      }
      
      // Create payment record
      const payment = {
        id: id(),
        loanId,
        memberId: loan.memberId,
        amount: paymentAmount,
        type: paymentType,
        date: paymentDate,
        method: paymentMethod,
        notes,
        timestamp: new Date().toISOString()
      };
      
      // Add payment to records
      DB.loanPayments.push(payment);
      
      // Create transaction record
      let transactionType, transactionDescription;
      
      if(paymentType === 'interest') {
        transactionType = 'Loan Interest';
        transactionDescription = 'Interest payment';
      } else {
        transactionType = 'Loan Repayment';
        transactionDescription = paymentType === 'full' ? 'Full loan repayment' : 
                             paymentType === 'installment' ? 'Loan installment payment' : 
                             'Principal payment';
      }
      
      DB.transactions.push({
        id: id(),
        memberId: loan.memberId,
        type: transactionType,
        amount: paymentAmount,
        paymentMode: paymentMethod,
        date: paymentDate,
        notes: `${transactionDescription} for ${loan.category} loan`,
        timestamp: new Date().toISOString(),
        loanId: loan.id
      });
      
      // Update loan if using installments
      if(loan.installments && loan.installments.enabled) {
        // Increment payments made
        loan.installments.paymentsMade = (loan.installments.paymentsMade || 0) + 1;
        
        // Set next payment date based on frequency
        const nextDate = new Date(paymentDate);
        if(loan.installments.frequency === 'Weekly') {
          nextDate.setDate(nextDate.getDate() + 7);
        } else if(loan.installments.frequency === 'Monthly') {
          nextDate.setMonth(nextDate.getMonth() + 1);
        } else if(loan.installments.frequency === 'Quarterly') {
          nextDate.setMonth(nextDate.getMonth() + 3);
        }
        loan.installments.nextPaymentDate = nextDate.toISOString();
        
        // Check if all installments are paid
        if(loan.installments.paymentsMade >= loan.installments.count) {
          // Check if the total paid equals or exceeds the total due amount
          const allPayments = [...DB.loanPayments.filter(p => p.loanId === loanId), payment];
          const totalPaidAmount = allPayments.reduce((sum, p) => sum + p.amount, 0);
          
          if(totalPaidAmount >= totalDue) {
            completeLoan(loanId, true); // Silent completion
          }
        }
      }
      
      // Check if full payment has been made
      totalPaid += paymentAmount;
      if(totalPaid >= totalDue && paymentType === 'full') {
        completeLoan(loanId, true); // Silent completion
      }
      
      saveDB();
      toast('Payment recorded successfully', 'success');
      closeModal('loanPaymentModal');
      renderLoansTable();
      renderDashboard();
    }

    function approveLoan(loanId){
      const l = DB.loans.find(x=>x.id===loanId);
      if(!l || l.status!=='Pending') return;
      if(!confirm('Approve this loan? This will disburse funds and record processing fee.')) return;

      l.status='Approved';
      l.approvalDate = new Date().toISOString();

      // record processing fee tx
      DB.transactions.push({
        id: id(),
        memberId: l.memberId,
        type: 'Loan Processing Fee',
        amount: safeParseNumber(l.processingFee),
        paymentMode: 'Cash',
        date: todayISO(),
        notes: `Loan processing fee for ${l.category}`,
        timestamp: new Date().toISOString(),
        loanId: l.id
      });

      // record loan disbursement tx (type Loan)
      DB.transactions.push({
        id: id(),
        memberId: l.memberId,
        type: 'Loan',
        amount: safeParseNumber(l.amount),
        paymentMode: 'Cash',
        date: todayISO(),
        notes: `Loan disbursement for ${l.category}`,
        timestamp: new Date().toISOString(),
        loanId: l.id
      });
      
      // Record commissioning fee if applicable
      if(l.commissionFee && l.commissionFee > 0) {
        DB.transactions.push({
          id: id(),
          memberId: l.memberId,
          type: 'Commissioning Fee',
          amount: safeParseNumber(l.commissionFee),
          paymentMode: 'Cash',
          date: todayISO(),
          notes: `Commissioning fee for ${l.category} loan`,
          timestamp: new Date().toISOString(),
          loanId: l.id
        });
      }
      
      // Record development fund if applicable
      if(l.developmentFund && l.developmentFund > 0) {
        DB.transactions.push({
          id: id(),
          memberId: l.memberId,
          type: 'Development Fund',
          amount: safeParseNumber(l.developmentFund),
          paymentMode: 'Cash',
          date: todayISO(),
          notes: `Development fund for ${l.category} loan`,
          timestamp: new Date().toISOString(),
          loanId: l.id
        });
      }
      
      // Set initial installment next payment date if applicable
      if(l.installments && l.installments.enabled) {
        const firstPaymentDate = new Date();
        
        // Set first payment due date based on frequency
        if(l.installments.frequency === 'Weekly') {
          firstPaymentDate.setDate(firstPaymentDate.getDate() + 7);
        } else if(l.installments.frequency === 'Monthly') {
          firstPaymentDate.setMonth(firstPaymentDate.getMonth() + 1);
        } else if(l.installments.frequency === 'Quarterly') {
          firstPaymentDate.setMonth(firstPaymentDate.getMonth() + 3);
        }
        
        l.installments.nextPaymentDate = firstPaymentDate.toISOString();
        l.installments.paymentsMade = 0;
      }

      saveDB();
      toast('Loan approved successfully', 'success');
      renderLoansTable();
      renderDashboard();
      refreshOverdueDot();
    }

    function rejectLoan(loanId){
      const l = DB.loans.find(x=>x.id===loanId);
      if(!l || l.status!=='Pending') return;
      const reason = prompt('Rejection reason:') || 'No reason provided';
      l.status='Rejected';
      l.rejectionDate = new Date().toISOString();
      l.rejectionReason = reason;
      saveDB();
      toast('Loan rejected', 'warning');
      renderLoansTable();
      refreshOverdueDot();
    }

    function completeLoan(loanId, silent = false){
      const l = DB.loans.find(x=>x.id===loanId);
      if(!l || l.status!=='Approved') return;
      
      if(!silent && !confirm(`Mark loan as completed? This records repayment + interest (${money(l.interestAmount)}).`)) return;

      l.status='Completed';
      l.completionDate = new Date().toISOString();

      // Only record transactions if not already paid through installments
      const existingPayments = DB.loanPayments.filter(p => p.loanId === loanId);
      const totalPaid = existingPayments.reduce((sum, p) => sum + p.amount, 0);
      const totalDue = l.amount + l.interestAmount;
      
      if(totalPaid < totalDue) {
        // Add transactions for remaining balance
        const remainingPrincipal = Math.max(0, l.amount - totalPaid);
        const remainingInterest = l.interestAmount;
        
        if(remainingPrincipal > 0) {
          DB.transactions.push({
            id: id(),
            memberId: l.memberId,
            type: 'Loan Repayment',
            amount: remainingPrincipal,
            paymentMode: 'Cash',
            date: todayISO(),
            notes: `Final loan principal repayment for ${l.category}`,
            timestamp: new Date().toISOString(),
            loanId: l.id
          });
        }
        
        if(remainingInterest > 0) {
          DB.transactions.push({
            id: id(),
            memberId: l.memberId,
            type: 'Loan Interest',
            amount: remainingInterest,
            paymentMode: 'Cash',
            date: todayISO(),
            notes: `Final interest payment for ${l.category}`,
            timestamp: new Date().toISOString(),
            loanId: l.id
          });
        }
      }

      saveDB();
      if(!silent) {
        toast('Loan marked as completed', 'success');
      }
      renderLoansTable();
      renderDashboard();
      refreshOverdueDot();
    }

    // -----------------------------
    // Interest Distribution
    // -----------------------------
    function setPeriod(p){
      distPeriod = p;
      ['daily','weekly','monthly','annually'].forEach(x=>{
        const b = $('p_'+x);
        if(!b) return;
        b.classList.toggle('outline', x!==p);
        // monthly is filled by default style; keep consistent:
        if(x===p){ b.classList.remove('outline'); }
        else{ b.classList.add('outline'); }
      });
      renderInterest();
    }

    function canDistributeNow(){
      const last = DB.lastDistributionDate?.[distPeriod];
      if(!last) return true;
      const lastD = new Date(last);
      const today = new Date(todayISO());

      if(distPeriod==='daily'){
        return lastD.toISOString().split('T')[0] !== today.toISOString().split('T')[0];
      }
      if(distPeriod==='monthly'){
        return lastD.getMonth()!==today.getMonth() || lastD.getFullYear()!==today.getFullYear();
      }
      if(distPeriod==='annually'){
        return lastD.getFullYear()!==today.getFullYear();
      }
      if(distPeriod==='weekly'){
        const wk = (d)=>{
          const start = new Date(d.getFullYear(),0,1);
          const days = Math.floor((d - start)/86400000);
          return Math.ceil((days + start.getDay()+1)/7);
        };
        return wk(lastD)!==wk(today) || lastD.getFullYear()!==today.getFullYear();
      }
      return true;
    }

    function renderInterest(){
      // calculate available interest: sum Loan Interest - already distributed totals
      let earned = 0;
      for(const t of DB.transactions) if(t.type==='Loan Interest') earned += t.amount;
      let distributed = 0;
      for(const d of DB.interestDistributions) distributed += (d.totalAmount||0);

      const available = earned - distributed;
      $('availInt').textContent = money(available);

      const last = DB.lastDistributionDate?.[distPeriod];
      $('lastDist').textContent = last ? formatDate(last) : 'Never';

      const eligible = DB.members.filter(m=> calcMemberSavings(m.id) > 0);
      $('eligibleCount').textContent = eligible.length;

      // populate table
      const tbody = $('distBody');
      tbody.innerHTML = '';
      if(eligible.length===0){
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center">No members with savings</td></tr>`;
        $('distTotal').textContent = money(0);
      }else{
        const totalSav = eligible.reduce((s,m)=> s + calcMemberSavings(m.id), 0);
        for(const m of eligible){
          const ms = calcMemberSavings(m.id);
          const pct = totalSav ? (ms/totalSav)*100 : 0;
          const amt = totalSav ? (ms/totalSav)*available : 0;
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${m.firstName} ${m.lastName}</td>
            <td>${m.accountNumber}</td>
            <td>${money(ms)}</td>
            <td>${pct.toFixed(2)}%</td>
            <td>${money(amt)}</td>`;
          tbody.appendChild(tr);
        }
        $('distTotal').textContent = money(available);
      }

      // button enable/disable
      const ok = canDistributeNow();
      $('distBtn').disabled = !ok;

      // build print preview area content
      $('interestPrintArea').classList.add('hidden');
    }

    function confirmDistribution(){
      if(!canDistributeNow()){
        toast(`Interest already distributed for this ${distPeriod} period`, 'warning');
        return;
      }

      let earned = 0;
      for(const t of DB.transactions) if(t.type==='Loan Interest') earned += t.amount;
      let distributed = 0;
      for(const d of DB.interestDistributions) distributed += (d.totalAmount||0);
      const available = earned - distributed;

      if(available <= 0){
        toast('No interest available for distribution', 'error');
        return;
      }
      if(!confirm(`Distribute ${money(available)} to members? This cannot be undone.`)) return;

      distributeInterest(available);
    }

    function distributeInterest(totalAmount){
      const eligible = DB.members.filter(m=> calcMemberSavings(m.id) > 0);
      if(eligible.length===0){ toast('No eligible members', 'warning'); return; }

      const totalSav = eligible.reduce((s,m)=> s + calcMemberSavings(m.id), 0);
      const distId = id();
      const distDate = $('distDate').value || todayISO();

      const dist = {
        id: distId,
        date: distDate,
        period: distPeriod,
        totalAmount,
        memberCount: eligible.length,
        details: []
      };

      for(const m of eligible){
        const ms = calcMemberSavings(m.id);
        const pct = totalSav ? (ms/totalSav)*100 : 0;
        const amt = totalSav ? (ms/totalSav)*totalAmount : 0;

        dist.details.push({ memberId:m.id, savings:ms, percentage:pct, amount:amt });

        DB.transactions.push({
          id: id(),
          memberId: m.id,
          type: 'Interest Distribution',
          amount: amt,
          paymentMode: 'System',
          date: distDate,
          notes: `Interest distribution (${distPeriod}) based on savings proportion`,
          timestamp: new Date().toISOString(),
          distributionId: distId
        });
      }

      DB.interestDistributions.push(dist);
      DB.lastDistributionDate[distPeriod] = distDate;

      saveDB();
      toast('Interest distributed successfully', 'success');
      renderInterest();
      renderDistributionHistory();
      renderDashboard();
    }

    function renderDistributionHistory(){
      const body = $('distHistBody');
      const rows = [...DB.interestDistributions].sort((a,b)=> new Date(b.date)-new Date(a.date));
      if(rows.length===0){
        body.innerHTML = `<tr><td colspan="5" style="text-align:center">No distribution history</td></tr>`;
        return;
      }
      body.innerHTML = rows.map(d=>`
        <tr>
          <td>${formatDate(d.date)}</td>
          <td>${d.period}</td>
          <td>${money(d.totalAmount)}</td>
          <td>${d.memberCount}</td>
          <td class="noPrint"><button class="btn small" onclick="viewDistribution('${d.id}')">Details</button></td>
        </tr>
      `).join('');
    }

    function viewDistribution(did){
      const d = DB.interestDistributions.find(x=>x.id===did);
      if(!d) return;
      const rows = d.details.map(x=>{
        const m = DB.members.find(mm=>mm.id===x.memberId);
        if(!m) return '';
        return `<tr>
          <td>${m.firstName} ${m.lastName}</td>
          <td>${m.accountNumber}</td>
          <td>${money(x.savings)}</td>
          <td>${Number(x.percentage||0).toFixed(2)}%</td>
          <td>${money(x.amount)}</td>
        </tr>`;
      }).join('');

      openDocModal('Distribution Details', `
        ${docHeaderHTML('INTEREST DISTRIBUTION DETAILS')}
        <div class="doc">
          <div class="kv"><b>Date</b><span>${formatDate(d.date)}</span></div>
          <div class="kv"><b>Period</b><span>${d.period}</span></div>
          <div class="kv"><b>Total Amount</b><span><b>${money(d.totalAmount)}</b></span></div>
          <div class="kv"><b>Members</b><span>${d.memberCount}</span></div>

          <div class="tableWrap" style="margin-top:10px">
            <table style="min-width:720px">
              <thead><tr><th>Member</th><th>Account</th><th>Savings</th><th>%</th><th>Interest</th></tr></thead>
              <tbody>${rows}</tbody>
              <tfoot><tr><th colspan="3">Total</th><th>100%</th><th>${money(d.totalAmount)}</th></tr></tfoot>
            </table>
          </div>
        </div>
      `);
    }
    
    // -----------------------------
    // Shares Management
    // -----------------------------
    function renderSharesSection() {
      // Show total shares and share metrics
      let totalShares = 0;
      let totalShareValue = 0;
      
      // Calculate share totals per member
      const memberShares = {};
      
      for(const t of DB.transactions) {
        if(t.type === 'Share Purchase') {
          totalShares += (t.shares || 0);
          totalShareValue += t.amount;
          
          // Track member shares
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) + (t.shares || 0);
        } else if(t.type === 'Share Selling') {
          totalShares -= (t.shares || 0);
          
          // Reduce member shares
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) - (t.shares || 0);
        }
      }
      
      // Update metrics
      $('totalShares').textContent = totalShares;
      $('totalShareValue').textContent = money(totalShareValue);
      $('currentSharePrice').textContent = money(DB.settings.sharePrice || 10000);
      
      // Set current date for dividend
      $('dividendDate').value = todayISO();
      
      // Render member shares table
      renderMemberShares(memberShares, totalShares);
      
      // Render dividend distribution history
      renderDividendHistory();
    }
    
    function renderMemberShares(memberShares, totalShares) {
      const body = $('sharesBody');
      
      // Filter to only members with shares
      const membersWithShares = Object.keys(memberShares)
        .filter(mid => memberShares[mid] > 0)
        .map(mid => {
          const m = DB.members.find(mem => mem.id === mid);
          if(!m) return null;
          
          return {
            id: mid,
            name: m.firstName + ' ' + m.lastName,
            accountNumber: m.accountNumber,
            shares: memberShares[mid],
            value: memberShares[mid] * (DB.settings.sharePrice || 10000),
            percentage: totalShares ? (memberShares[mid] / totalShares * 100).toFixed(2) : 0
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.shares - a.shares);
      
      if(membersWithShares.length === 0) {
        body.innerHTML = '<tr><td colspan="5" style="text-align:center">No members with shares</td></tr>';
        return;
      }
      
      body.innerHTML = membersWithShares.map(m => `
        <tr>
          <td>${m.accountNumber}</td>
          <td>${m.name}</td>
          <td>${m.shares}</td>
          <td>${money(m.value)}</td>
          <td>${m.percentage}%</td>
        </tr>
      `).join('');
      
      // If in member portal, filter to only show current member's shares
      if(currentUser?.role === 'member') {
        const memberShareData = membersWithShares.find(m => m.id === currentUser.memberId);
        body.innerHTML = memberShareData ? `
          <tr>
            <td>${memberShareData.accountNumber}</td>
            <td>${memberShareData.name}</td>
            <td>${memberShareData.shares}</td>
            <td>${money(memberShareData.value)}</td>
            <td>${memberShareData.percentage}%</td>
          </tr>
        ` : '<tr><td colspan="5" style="text-align:center">You don\'t have any shares</td></tr>';
      }
    }
    
    function previewDividendDistribution() {
      const dividendAmount = safeParseNumber($('dividendAmount').value);
      if(dividendAmount <= 0) {
        toast('Please enter a valid dividend amount', 'error');
        return;
      }
      
      // Calculate shares per member
      const memberShares = {};
      let totalShares = 0;
      
      for(const t of DB.transactions) {
        if(t.type === 'Share Purchase') {
          totalShares += (t.shares || 0);
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) + (t.shares || 0);
        } else if(t.type === 'Share Selling') {
          totalShares -= (t.shares || 0);
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) - (t.shares || 0);
        }
      }
      
      // Filter to only members with shares
      const membersWithShares = Object.keys(memberShares)
        .filter(mid => memberShares[mid] > 0)
        .map(mid => {
          const m = DB.members.find(mem => mem.id === mid);
          if(!m) return null;
          
          const percentage = totalShares ? (memberShares[mid] / totalShares * 100) : 0;
          const dividendShare = totalShares ? (memberShares[mid] / totalShares * dividendAmount) : 0;
          
          return {
            id: mid,
            name: m.firstName + ' ' + m.lastName,
            accountNumber: m.accountNumber,
            shares: memberShares[mid],
            percentage: percentage.toFixed(2),
            dividend: dividendShare
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.shares - a.shares);
      
      // Update dividend table
      const body = $('dividendBody');
      
      if(membersWithShares.length === 0) {
        body.innerHTML = '<tr><td colspan="5" style="text-align:center">No members with shares</td></tr>';
        $('dividendTotal').textContent = money(0);
        $('dividendBtn').disabled = true;
        return;
      }
      
      body.innerHTML = membersWithShares.map(m => `
        <tr>
          <td>${m.name}</td>
          <td>${m.accountNumber}</td>
          <td>${m.shares}</td>
          <td>${m.percentage}%</td>
          <td>${money(m.dividend)}</td>
        </tr>
      `).join('');
      
      $('dividendTotal').textContent = money(dividendAmount);
      $('dividendBtn').disabled = false;
      
      // Create printable version
      $('sharesPrintArea').innerHTML = `
        ${docHeaderHTML('SHARE DIVIDEND DISTRIBUTION')}
        <div class="doc">
          <div class="kv"><b>Date</b><span>${formatDate($('dividendDate').value)}</span></div>
          <div class="kv"><b>Total Dividend Amount</b><span>${money(dividendAmount)}</span></div>
          <div class="kv"><b>Total Shares</b><span>${totalShares}</span></div>
          <div class="kv"><b>Members</b><span>${membersWithShares.length}</span></div>
          
          <div class="tableWrap" style="margin-top:10px">
            <table style="min-width:720px">
              <thead><tr><th>Member</th><th>Account</th><th>Shares</th><th>%</th><th>Dividend</th></tr></thead>
              <tbody>
                ${membersWithShares.map(m => `
                  <tr>
                    <td>${m.name}</td>
                    <td>${m.accountNumber}</td>
                    <td>${m.shares}</td>
                    <td>${m.percentage}%</td>
                    <td>${money(m.dividend)}</td>
                  </tr>
                `).join('')}
              </tbody>
              <tfoot><tr><th colspan="3">Total</th><th>100%</th><th>${money(dividendAmount)}</th></tr></tfoot>
            </table>
          </div>
        </div>
      `;
      $('sharesPrintArea').classList.remove('hidden');
    }
    
    function distributeShareDividends() {
      const dividendAmount = safeParseNumber($('dividendAmount').value);
      if(dividendAmount <= 0) {
        toast('Please enter a valid dividend amount', 'error');
        return;
      }
      
      if(!confirm(`Distribute ${money(dividendAmount)} as share dividends? This cannot be undone.`)) {
        return;
      }
      
      // Calculate shares per member
      const memberShares = {};
      let totalShares = 0;
      
      for(const t of DB.transactions) {
        if(t.type === 'Share Purchase') {
          totalShares += (t.shares || 0);
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) + (t.shares || 0);
        } else if(t.type === 'Share Selling') {
          totalShares -= (t.shares || 0);
          memberShares[t.memberId] = (memberShares[t.memberId] || 0) - (t.shares || 0);
        }
      }
      
      // Filter to only members with shares
      const membersWithShares = Object.keys(memberShares)
        .filter(mid => memberShares[mid] > 0)
        .map(mid => {
          const m = DB.members.find(mem => mem.id === mid);
          if(!m) return null;
          
          const percentage = totalShares ? (memberShares[mid] / totalShares * 100) : 0;
          const dividendShare = totalShares ? (memberShares[mid] / totalShares * dividendAmount) : 0;
          
          return {
            id: mid,
            name: m.firstName + ' ' + m.lastName,
            accountNumber: m.accountNumber,
            shares: memberShares[mid],
            percentage: percentage,
            dividend: dividendShare
          };
        })
        .filter(Boolean);
      
      if(membersWithShares.length === 0) {
        toast('No members with shares found', 'error');
        return;
      }
      
      // Create distribution record
      const distId = id();
      const distDate = $('dividendDate').value || todayISO();
      
      const dist = {
        id: distId,
        date: distDate,
        totalAmount: dividendAmount,
        memberCount: membersWithShares.length,
        totalShares: totalShares,
        details: membersWithShares.map(m => ({
          memberId: m.id,
          shares: m.shares,
          percentage: m.percentage,
          amount: m.dividend
        }))
      };
      
      // Record transactions
      for(const m of membersWithShares) {
        DB.transactions.push({
          id: id(),
          memberId: m.id,
          type: 'Share Dividend',
          amount: m.dividend,
          paymentMode: 'System',
          date: distDate,
          notes: `Share dividend based on ${m.shares} shares (${m.percentage.toFixed(2)}%)`,
          timestamp: new Date().toISOString(),
          distributionId: distId
        });
      }
      
      DB.shareDividendDistributions.push(dist);
      saveDB();
      
      toast('Share dividends distributed successfully', 'success');
      $('dividendAmount').value = 0;
      renderSharesSection();
      renderDashboard();
    }
    
    function renderDividendHistory() {
      const body = $('dividendHistBody');
      const rows = [...DB.shareDividendDistributions].sort((a, b) => new Date(b.date) - new Date(a.date));
      
      if(rows.length === 0) {
        body.innerHTML = `<tr><td colspan="4" style="text-align:center">No dividend distribution history</td></tr>`;
        return;
      }
      
      body.innerHTML = rows.map(d => `
        <tr>
          <td>${formatDate(d.date)}</td>
          <td>${money(d.totalAmount)}</td>
          <td>${d.memberCount}</td>
          <td class="noPrint"><button class="btn small" onclick="viewDividendDistribution('${d.id}')">Details</button></td>
        </tr>
      `).join('');
    }
    
    function viewDividendDistribution(did) {
      const d = DB.shareDividendDistributions.find(x => x.id === did);
      if(!d) return;
      
      const rows = d.details.map(x => {
        const m = DB.members.find(mm => mm.id === x.memberId);
        if(!m) return '';
        return `<tr>
          <td>${m.firstName} ${m.lastName}</td>
          <td>${m.accountNumber}</td>
          <td>${x.shares}</td>
          <td>${Number(x.percentage || 0).toFixed(2)}%</td>
          <td>${money(x.amount)}</td>
        </tr>`;
      }).join('');
      
      openDocModal('Dividend Distribution Details', `
        ${docHeaderHTML('SHARE DIVIDEND DISTRIBUTION DETAILS')}
        <div class="doc">
          <div class="kv"><b>Date</b><span>${formatDate(d.date)}</span></div>
          <div class="kv"><b>Total Amount</b><span><b>${money(d.totalAmount)}</b></span></div>
          <div class="kv"><b>Total Shares</b><span>${d.totalShares || 'N/A'}</span></div>
          <div class="kv"><b>Members</b><span>${d.memberCount}</span></div>
          
          <div class="tableWrap" style="margin-top:10px">
            <table style="min-width:720px">
              <thead><tr><th>Member</th><th>Account</th><th>Shares</th><th>%</th><th>Dividend</th></tr></thead>
              <tbody>${rows}</tbody>
              <tfoot><tr><th colspan="3">Total</th><th>100%</th><th>${money(d.totalAmount)}</th></tr></tfoot>
            </table>
          </div>
        </div>
      `);
    }

    // -----------------------------
    // Expenses
    // -----------------------------
    function recordExpense(e){
      e.preventDefault();
      let cat = $('eCat').value;
      if(cat==='Other'){
        cat = $('eCatOther').value.trim();
        if(!cat){ toast('Please specify the expense category', 'error'); return; }
      }
      
      // Check if there's enough cash in cashier pocket
      const cashInCashierPocket = calcTotals().cashInCashierPocket;
      const expenseAmount = safeParseNumber($('eAmt').value);
      
      if(expenseAmount > cashInCashierPocket) {
        toast('Expense amount exceeds available cash in cashier pocket', 'error');
        return;
      }
      
      const exp = {
        id: id(),
        category: cat,
        amount: expenseAmount,
        date: $('eDate').value,
        paymentMethod: $('ePay').value,
        description: $('eDesc').value.trim(),
        timestamp: new Date().toISOString()
      };
      DB.expenses.push(exp);
      saveDB();
      toast('Expense recorded successfully', 'success');
      e.target.reset();
      $('eDate').value=todayISO();
      $('eCatOtherWrap').classList.add('hidden');
      renderExpenses();
      renderDashboard();
    }

    function renderExpenses(){
      let rows = [...DB.expenses].sort((a,b)=> (new Date(b.date)-new Date(a.date)) || (new Date(b.timestamp||0)-new Date(a.timestamp||0)));
      const body = $('expBody');
      if(rows.length===0){
        body.innerHTML = `<tr><td colspan="6" style="text-align:center">No expenses recorded</td></tr>`;
        return;
      }
      body.innerHTML = rows.map(e=>{
        const acts = currentUser.role==='admin'
          ? `<button class="btn danger small" onclick="deleteExpense('${e.id}')">Delete</button>`
          : '';
        return `<tr>
          <td>${formatDate(e.date)}</td>
          <td>${e.category}</td>
          <td>${money(e.amount)}</td>
          <td>${e.paymentMethod}</td>
          <td>${escapeHTML(e.description)}</td>
          <td class="noPrint">${acts}</td>
        </tr>`;
      }).join('');
    }
    function deleteExpense(eid){
      if(!confirm('Delete this expense?')) return;
      DB.expenses = DB.expenses.filter(x=>x.id!==eid);
      saveDB();
      toast('Expense deleted', 'success');
      renderExpenses();
      renderDashboard();
    }

    // -----------------------------
    // Reports
    // -----------------------------
    function initReportDates(){
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      const last = new Date(now.getFullYear(), now.getMonth()+1, 0).toISOString().split('T')[0];
      $('rfFrom').value = first; $('rfTo').value = last;
      $('rtFrom').value = first; $('rtTo').value = last;
      $('rLFrom').value = first; $('rLTo').value = last;
      $('rSFrom').value = first; $('rSTo').value = last;
    }
    function populateReportMembers(){
      const list = currentUser.role==='member' ? DB.members.filter(m=>m.id===currentUser.memberId) : DB.members;
      
      // Sort alphabetically by name
      list.sort((a, b) => a.firstName.localeCompare(b.firstName));
      
      $('rlMember').innerHTML = `<option value="">Choose Member</option>` + list.map(m=>`<option value="${m.id}">${m.accountNumber} - ${m.firstName} ${m.lastName}</option>`).join('');
    }
    function setReportTab(k){
      ['fin','ledger','tx','loans','shares','trial','bs'].forEach(x=>{
        $('rep_'+x).classList.add('hidden');
        $('repTab_'+x).classList.remove('active');
      });
      $('rep_'+k).classList.remove('hidden');
      $('repTab_'+k).classList.add('active');
      $('repOut').innerHTML='';
    }

    function filterByDate(list, from, to, getDate){
      return list.filter(x=>{
        const d = getDate(x);
        return d >= from && d <= to;
      });
    }

    function generateFinancialStatement(){
      const from = $('rfFrom').value, to = $('rfTo').value;
      if(!from || !to){ toast('Select both dates', 'error'); return; }

      const tx = filterByDate(DB.transactions, from, to, t=>t.date);
      const ex = filterByDate(DB.expenses, from, to, e=>e.date);

      const m = calcFinancialMetrics(tx, ex);

      $('repOut').innerHTML = `
        ${docHeaderHTML('FINANCIAL STATEMENT', `Period: ${formatDate(from)} to ${formatDate(to)} • Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <div class="row2">
            <div>
              <b>Income</b>
              <div class="tableWrap" style="margin-top:8px">
                <table style="min-width:520px">
                  <tbody>
                    ${rowKV('Membership Fees', money(m.membershipFees))}
                    ${rowKV('Loan Application Fees', money(m.loanAppFees))}
                    ${rowKV('Loan Processing Fees', money(m.loanProcFees))}
                    ${rowKV('Interest from Loans', money(m.interestEarned))}
                    ${rowKV('Development Fund', money(m.developmentFund))}
                    ${rowKV('Commissioning Fees', money(m.commissioningFees))}
                    ${rowKV('Welfare Fund', money(m.welfareFees))}
                    ${rowKV('Passbook Sales', money(m.passbookFees))}
                    ${rowKV('<b>Total Income</b>', '<b>'+money(m.totalIncome)+'</b>')}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <b>Cash Flow</b>
              <div class="tableWrap" style="margin-top:8px">
                <table style="min-width:520px">
                  <tbody>
                    ${rowKV('Total Savings In', money(m.totalSavings))}
                    ${rowKV('Total Fixed Savings', money(m.totalFixedSavings))}
                    ${rowKV('Total Withdrawals', money(m.totalWithdrawals))}
                    ${rowKV('Loans Disbursed', money(m.loansGiven))}
                    ${rowKV('Loans Repaid', money(m.loansReturned))}
                    ${rowKV('Share Purchases', money(m.totalShareValue))}
                    ${rowKV('Cash in Cashier Pocket', money(m.cashInCashierPocket))}
                    ${rowKV('Cash at Bank', money(m.cashDepositedInBank))}
                    ${rowKV('Total Expenses', money(m.totalExpenses))}
                    ${rowKV('<b>Net Cash Flow</b>', '<b>'+money(m.netCashFlow)+'</b>')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div style="margin-top:12px">
            <b>Expense Summary</b>
            <div class="tableWrap" style="margin-top:8px">
              <table style="min-width:720px">
                <thead><tr><th>Category</th><th>Amount</th><th>%</th></tr></thead>
                <tbody>${expenseSummaryRows(ex)}</tbody>
                <tfoot><tr><th>Total</th><th>${money(m.totalExpenses)}</th><th>100%</th></tr></tfoot>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    function calcFinancialMetrics(tx, ex){
      let o = {
        totalSavings:0,totalFixedSavings:0,totalWithdrawals:0,
        membershipFees:0,loanAppFees:0,loanProcFees:0,
        developmentFund:0,welfareFees:0,passbookFees:0,
        interestEarned:0,loansGiven:0,loansReturned:0,
        totalShareValue:0,totalShares:0,commissioningFees:0,
        cashInCashierPocket:0,cashDepositedInBank:0
      };
      for(const t of tx){
        switch(t.type){
          case 'Savings': o.totalSavings += t.amount; break;
          case 'Fixed Savings': o.totalFixedSavings += t.amount; break;
          case 'Withdrawal': o.totalWithdrawals += t.amount; break;
          case 'Membership Fee': o.membershipFees += t.amount; break;
          case 'Loan Application Fee': o.loanAppFees += t.amount; break;
          case 'Loan Processing Fee': o.loanProcFees += t.amount; break;
          case 'Development Fund': o.developmentFund += t.amount; break;
          case 'Welfare Fee': o.welfareFees += t.amount; break;
          case 'Buying member passbook': o.passbookFees += t.amount; break;
          case 'Loan Interest': o.interestEarned += t.amount; break;
          case 'Loan': o.loansGiven += t.amount; break;
          case 'Loan Repayment': o.loansReturned += t.amount; break;
          case 'Commissioning Fee': o.commissioningFees += t.amount; break;
          case 'Keep Sacco Cash in Cashier Pocket': o.cashInCashierPocket += t.amount; break;
          case 'Deposit Sacco Cash Balance in Bank Account': o.cashDepositedInBank += t.amount; break;
          case 'Share Purchase': 
            o.totalShareValue += t.amount; 
            o.totalShares += (t.shares || 0);
            break;
        }
      }
      o.totalExpenses = ex.reduce((s,e)=>s+e.amount,0);
      o.totalIncome = o.membershipFees+o.loanAppFees+o.loanProcFees+o.interestEarned+o.developmentFund+o.welfareFees+o.passbookFees+o.commissioningFees;
      o.netCashFlow = o.totalSavings+o.totalFixedSavings+o.loansReturned+o.totalIncome+o.totalShareValue+o.cashDepositedInBank - o.totalWithdrawals - o.loansGiven - o.totalExpenses - o.cashInCashierPocket;
      return o;
    }

    function expenseSummaryRows(ex){
      if(ex.length===0) return `<tr><td colspan="3" style="text-align:center">No expenses</td></tr>`;
      const cat = {};
      let total = 0;
      for(const e of ex){
        cat[e.category] = (cat[e.category]||0) + e.amount;
        total += e.amount;
      }
      return Object.entries(cat).map(([k,v])=>{
        const pct = total ? (v/total)*100 : 0;
        return `<tr><td>${escapeHTML(k)}</td><td>${money(v)}</td><td>${pct.toFixed(2)}%</td></tr>`;
      }).join('');
    }

    function generateMemberLedger(){
      const mid = $('rlMember').value;
      if(!mid){ toast('Select a member', 'error'); return; }
      const m = DB.members.find(x=>x.id===mid);
      if(!m) return;

      const tx = DB.transactions.filter(t=>t.memberId===mid).sort((a,b)=>new Date(a.date)-new Date(b.date));
      let bal = 0;
      const rows = tx.map(t=>{
        let effect = 0;
        if(t.type==='Savings' || t.type==='Fixed Savings' || t.type==='Interest Distribution' || t.type==='Share Dividend'){ 
          effect = t.amount; 
          bal += t.amount; 
        }
        if(t.type==='Withdrawal'){ 
          effect = -t.amount; 
          bal -= t.amount; 
        }
        return `<tr>
          <td>${formatDate(t.date)}</td>
          <td>${t.type}${t.description?': '+t.description:''}</td>
          <td>${money(t.amount)}</td>
          <td>${effect>0? '+'+money(effect): effect<0? '-'+money(Math.abs(effect)) : money(0)}</td>
          <td>${money(bal)}</td>
        </tr>`;
      }).join('');
      
      // Calculate shares
      const shares = calcMemberShares(mid);
      const shareValue = shares * (DB.settings.sharePrice || 10000);
      
      // Gather loan information
      const memberLoans = DB.loans.filter(l => l.memberId === mid);
      let loanInfo = '';
      if(memberLoans.length > 0) {
        loanInfo = `
          <div style="margin-top:16px">
            <b>Loan History</b>
            <div class="tableWrap" style="margin-top:8px">
              <table style="min-width:720px">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  ${memberLoans.map(l => `
                    <tr>
                      <td>${formatDate(l.applicationDate)}</td>
                      <td>${l.category}</td>
                      <td>${money(l.amount)}</td>
                      <td>${l.status}${(l.status === 'Approved' && isOverdue(l)) ? ' (Overdue)' : ''}</td>
                      <td>${formatDate(l.dueDate)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      $('repOut').innerHTML = `
        ${docHeaderHTML('MEMBER LEDGER', `Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <div class="docGrid">
            <div>
              ${m.photo ? `<img src="${m.photo}" style="max-width:100%;border-radius:12px;border:1px solid #e5e7eb"/>`
                        : `<div style="padding:18px;border-radius:12px;background:#f3f4f6;text-align:center;border:1px solid #e5e7eb"><b>No Photo</b></div>`}
            </div>
            <div>
              <div class="kv"><b>Name</b><span>${m.firstName} ${m.lastName}</span></div>
              <div class="kv"><b>Account No</b><span>${m.accountNumber}</span></div>
              <div class="kv"><b>Phone</b><span>${m.phone}</span></div>
              <div class="kv"><b>Account Type</b><span>${m.accountType}</span></div>
              <div class="kv"><b>Registration Date</b><span>${formatDate(m.registrationDate)}</span></div>
              <div class="kv"><b>Current Balance</b><span><b>${money(bal)}</b></span></div>
              <div class="kv"><b>Shares Owned</b><span><b>${shares} (${money(shareValue)})</b></span></div>
            </div>
          </div>

          <div class="tableWrap" style="margin-top:10px">
            <table style="min-width:820px">
              <thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Effect</th><th>Balance</th></tr></thead>
              <tbody>${tx.length?rows:`<tr><td colspan="5" style="text-align:center">No transactions found</td></tr>`}</tbody>
            </table>
          </div>
          
          ${loanInfo}
        </div>
      `;
    }

    function generateTransactionsReport(){
      const from=$('rtFrom').value, to=$('rtTo').value, type=$('rtType').value;
      if(!from||!to){ toast('Select both dates','error'); return; }
      let tx = filterByDate(DB.transactions, from, to, t=>t.date);
      if(currentUser.role==='member') tx = tx.filter(t=>t.memberId===currentUser.memberId);
      if(type) tx = tx.filter(t=>t.type===type);
      tx.sort((a,b)=>new Date(a.date)-new Date(b.date));
      const total = tx.reduce((s,t)=>s+t.amount,0);

      const byType = {};
      for(const t of tx) byType[t.type] = (byType[t.type]||0) + t.amount;

      $('repOut').innerHTML = `
        ${docHeaderHTML('TRANSACTIONS REPORT', `Period: ${formatDate(from)} to ${formatDate(to)} • Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <b>Summary</b>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:720px">
              <thead><tr><th>Type</th><th>Amount</th><th>%</th></tr></thead>
              <tbody>
                ${Object.keys(byType).length ? Object.entries(byType).map(([k,v])=>{
                  const pct = total ? (v/total)*100 : 0;
                  return `<tr><td>${k}</td><td>${money(v)}</td><td>${pct.toFixed(2)}%</td></tr>`;
                }).join('') : `<tr><td colspan="3" style="text-align:center">No transactions</td></tr>`}
              </tbody>
              <tfoot><tr><th>Total</th><th>${money(total)}</th><th>100%</th></tr></tfoot>
            </table>
          </div>

          <div style="margin-top:12px"><b>Details</b></div>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:900px">
              <thead><tr><th>Date</th><th>Member</th><th>Type</th><th>Amount</th><th>Mode</th></tr></thead>
              <tbody>
                ${tx.length ? tx.map(t=>{
                  return `<tr>
                    <td>${formatDate(t.date)}</td>
                    <td>${memberName(t.memberId)}</td>
                    <td>${t.type}${t.description?': '+t.description:''}</td>
                    <td>${money(t.amount)}</td>
                    <td>${t.paymentMode||'N/A'}</td>
                  </tr>`;
                }).join('') : `<tr><td colspan="5" style="text-align:center">No transactions</td></tr>`}
              </tbody>
              <tfoot><tr><th colspan="3">Total</th><th>${money(total)}</th><th></th></tr></tfoot>
            </table>
          </div>
        </div>
      `;
    }

    function generateLoansReport(){
      const from=$('rLFrom').value, to=$('rLTo').value, status=$('rLStatus').value;
      if(!from||!to){ toast('Select both dates','error'); return; }

      let loans = DB.loans.filter(l=>{
        const d = (l.applicationDate||'').split('T')[0];
        return d>=from && d<=to;
      });
      if(currentUser.role==='member') loans = loans.filter(l=>l.memberId===currentUser.memberId);
      if(status) loans = loans.filter(l=>l.status===status);
      loans.sort((a,b)=>new Date(a.applicationDate)-new Date(b.applicationDate));

      const totalAmount = loans.reduce((s,l)=>s+l.amount,0);
      const totalInterest = loans.reduce((s,l)=>s+(l.interestAmount||0),0);
      const totalFees = loans.reduce((s,l)=>s+(l.processingFee||0),0);
      const totalCommission = loans.reduce((s,l)=>s+(l.commissionFee||0),0);
      const totalDev = loans.reduce((s,l)=>s+(l.developmentFund||0),0);

      const group = {};
      for(const l of loans){
        group[l.status] = group[l.status] || {count:0, amount:0, interest:0};
        group[l.status].count++;
        group[l.status].amount += l.amount;
        group[l.status].interest += (l.interestAmount||0);
      }

      $('repOut').innerHTML = `
        ${docHeaderHTML('LOANS REPORT', `Period: ${formatDate(from)} to ${formatDate(to)} • Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <b>Summary</b>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:860px">
              <thead><tr><th>Status</th><th>Count</th><th>Principal</th><th>Interest</th><th>Total Value</th></tr></thead>
              <tbody>
                ${Object.keys(group).length ? Object.entries(group).map(([k,v])=>{
                  return `<tr>
                    <td>${k}</td>
                    <td>${v.count}</td>
                    <td>${money(v.amount)}</td>
                    <td>${money(v.interest)}</td>
                    <td>${money(v.amount+v.interest)}</td>
                  </tr>`;
                }).join('') : `<tr><td colspan="5" style="text-align:center">No loans</td></tr>`}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total</th><th>${loans.length}</th><th>${money(totalAmount)}</th><th>${money(totalInterest)}</th><th>${money(totalAmount+totalInterest)}</th>
                </tr>
              </tfoot>
            </table>
          </div>

          <div style="margin-top:12px"><b>Details</b></div>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:980px">
              <thead><tr><th>Applied</th><th>Member</th><th>Category</th><th>Amount</th><th>Interest</th><th>Total</th><th>Status</th><th>Due</th></tr></thead>
              <tbody>
                ${loans.length ? loans.map(l=>`
                  <tr>
                    <td>${formatDate(l.applicationDate)}</td>
                    <td>${memberName(l.memberId)}</td>
                    <td>${l.category}</td>
                    <td>${money(l.amount)}</td>
                    <td>${money(l.interestAmount||0)}</td>
                    <td>${money(l.amount + (l.interestAmount||0))}</td>
                    <td>${l.status}${(l.status==='Approved' && isOverdue(l))?' (Overdue)':''}</td>
                    <td>${formatDate(l.dueDate)}</td>
                  </tr>
                `).join('') : `<tr><td colspan="8" style="text-align:center">No loans</td></tr>`}
              </tbody>
            </table>
          </div>

          <div style="margin-top:12px" class="note">
            Processing Fees Total: <b>${money(totalFees)}</b> &bull; 
            Commissioning Fees: <b>${money(totalCommission)}</b> &bull;
            Development Fund: <b>${money(totalDev)}</b>
          </div>
        </div>
      `;
    }
    
    function generateSharesReport() {
      const from=$('rSFrom').value, to=$('rSTo').value;
      if(!from||!to){ toast('Select both dates','error'); return; }
      
      // Get share transactions
      let shareTx = DB.transactions
        .filter(t => (t.type === 'Share Purchase' || t.type === 'Share Selling' || t.type === 'Share Dividend'))
        .filter(t => t.date >= from && t.date <= to);
        
      if(currentUser.role === 'member') {
        shareTx = shareTx.filter(t => t.memberId === currentUser.memberId);
      }
      
      shareTx.sort((a, b) => new Date(a.date) - new Date(b.date));
      
      // Calculate totals
      const totalPurchases = shareTx
        .filter(t => t.type === 'Share Purchase')
        .reduce((sum, t) => sum + t.amount, 0);
        
      const totalShares = shareTx
        .filter(t => t.type === 'Share Purchase')
        .reduce((sum, t) => sum + (t.shares || 0), 0) - 
        shareTx
        .filter(t => t.type === 'Share Selling')
        .reduce((sum, t) => sum + (t.shares || 0), 0);
        
      const totalDividends = shareTx
        .filter(t => t.type === 'Share Dividend')
        .reduce((sum, t) => sum + t.amount, 0);
        
      // Calculate member shares in this period
      const memberShareSummary = {};
      for(const t of shareTx) {
        if(!memberShareSummary[t.memberId]) {
          memberShareSummary[t.memberId] = {
            purchases: 0,
            sales: 0,
            dividends: 0,
            shares: 0
          };
        }
        
        if(t.type === 'Share Purchase') {
          memberShareSummary[t.memberId].purchases += t.amount;
          memberShareSummary[t.memberId].shares += (t.shares || 0);
        } else if(t.type === 'Share Selling') {
          memberShareSummary[t.memberId].sales += t.amount;
          memberShareSummary[t.memberId].shares -= (t.shares || 0);
        } else if(t.type === 'Share Dividend') {
          memberShareSummary[t.memberId].dividends += t.amount;
        }
      }
      
      // Create member rows
      const memberRows = Object.entries(memberShareSummary)
        .map(([mid, data]) => {
          const m = DB.members.find(mem => mem.id === mid);
          if(!m) return '';
          
          return `<tr>
            <td>${m.firstName} ${m.lastName}</td>
            <td>${m.accountNumber}</td>
            <td>${data.shares}</td>
            <td>${money(data.purchases)}</td>
            <td>${money(data.sales)}</td>
            <td>${money(data.dividends)}</td>
          </tr>`;
        })
        .join('');
      
      $('repOut').innerHTML = `
        ${docHeaderHTML('SHARES REPORT', `Period: ${formatDate(from)} to ${formatDate(to)} • Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <b>Summary</b>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:720px">
              <tbody>
                ${rowKV('Total Share Purchases', money(totalPurchases))}
                ${rowKV('Net Shares in Period', totalShares)}
                ${rowKV('Share Value', money(totalPurchases))}
                ${rowKV('Dividends Distributed', money(totalDividends))}
                ${rowKV('Current Share Price', money(DB.settings.sharePrice || 10000))}
              </tbody>
            </table>
          </div>
          
          <div style="margin-top:12px"><b>Member Share Summary</b></div>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:860px">
              <thead>
                <tr><th>Member</th><th>Account</th><th>Shares</th><th>Purchases</th><th>Sales</th><th>Dividends</th></tr>
              </thead>
              <tbody>
                ${memberRows || '<tr><td colspan="6" style="text-align:center">No share transactions in this period</td></tr>'}
              </tbody>
            </table>
          </div>
          
          <div style="margin-top:12px"><b>Transaction Details</b></div>
          <div class="tableWrap" style="margin-top:8px">
            <table style="min-width:900px">
              <thead>
                <tr><th>Date</th><th>Member</th><th>Type</th><th>Shares</th><th>Amount</th></tr>
              </thead>
              <tbody>
                ${shareTx.length ? shareTx.map(t => `
                  <tr>
                    <td>${formatDate(t.date)}</td>
                    <td>${memberName(t.memberId)}</td>
                    <td>${t.type}</td>
                    <td>${t.type === 'Share Purchase' || t.type === 'Share Selling' ? (t.shares || 0) : '-'}</td>
                    <td>${money(t.amount)}</td>
                  </tr>
                `).join('') : '<tr><td colspan="5" style="text-align:center">No share transactions in this period</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // New: Trial Balance
    function generateTrialBalance(){
      const t = calcTotals();

      // Treat Treasury as Cash.
      // Treat Members savings as Liability: total member savings balances (sum of balances).
      const membersSavingsTotal = DB.members.reduce((s,m)=> s + Math.max(0, calcMemberSavings(m.id)), 0);

      // Loans outstanding: approved but not completed principal outstanding
      const loansOutstanding = DB.loans
        .filter(l=>l.status==='Approved')
        .reduce((s,l)=> s + (l.amount||0), 0);

      // Basic trial balance lines (simplified)
      const debits = [
        ['Cash in Cashier Pocket', t.cashInCashierPocket],
        ['Cash at Bank', t.treasury],
        ['Loans Outstanding (Principal)', loansOutstanding]
      ];
      const credits = [
        ['Members Savings (Liability)', membersSavingsTotal],
        ['Share Capital', t.totalShareValue]
      ];

      // Balancing figure: "Retained Surplus/Deficit" to balance
      const debitSum = debits.reduce((s,x)=>s+x[1],0);
      const creditSumBase = credits.reduce((s,x)=>s+x[1],0);
      const diff = debitSum - creditSumBase;
      if(diff > 0){
        credits.push(['Retained Surplus (Balancing)', diff]);
      }else if(diff < 0){
        debits.push(['Retained Deficit (Balancing)', Math.abs(diff)]);
      }

      const debitSum2 = debits.reduce((s,x)=>s+x[1],0);
      const creditSum2 = credits.reduce((s,x)=>s+x[1],0);

      $('repOut').innerHTML = `
        ${docHeaderHTML('TRIAL BALANCE', `Generated: ${formatDate(new Date())}`)}
        <div class="doc">
          <div class="tableWrap">
            <table style="min-width:780px">
              <thead><tr><th>Account</th><th>Debit (UGX)</th><th>Credit (UGX)</th></tr></thead>
              <tbody>
                ${debits.map(x=>`<tr><td>${x[0]}</td><td>${num(x[1])}</td><td></td></tr>`).join('')}
                ${credits.map(x=>`<tr><td>${x[0]}</td><td></td><td>${num(x[1])}</td></tr>`).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total</th>
                  <th>${num(debitSum2)}</th>
                  <th>${num(creditSum2)}</th>
                </tr>
              </tfoot>
            </table>
          </div>
          <div class="note" style="margin-top:10px">
            Note: This is an automatically formulated internal trial balance based on recorded transactions, loans, expenses and computed treasury.
          </div>
        </div>
      `;
    }

    // New: Balance Sheet
    function generateBalanceSheet(){
      const t = calcTotals();
      const membersSavingsTotal = DB.members.reduce((s,m)=> s + Math.max(0, calcMemberSavings(m.id)), 0);
      const loansOutstanding = DB.loans.filter(l=>l.status==='Approved').reduce((s,l)=>s+(l.amount||0),0);

      const assets = [
        ['Cash in Cashier Pocket', t.cashInCashierPocket],
        ['Cash at Bank', t.treasury],
        ['Loans Outstanding (Principal)', loansOutstanding]
      ];
      const assetsTotal = assets.reduce((s,x)=>s+x[1],0);

      const liabilities = [
        ['Members Savings (Liability)', membersSavingsTotal],
        ['Share Capital', t.totalShareValue]
      ];
      const liabTotal = liabilities.reduce((s,x)=>s+x[1],0);

      const equity = [
        ['Retained Surplus/Deficit', assetsTotal - liabTotal]
      ];
      const eqTotal = equity.reduce((s,x)=>s+x[1],0);

      $('repOut').innerHTML = `
        ${docHeaderHTML('BALANCE SHEET', `As at: ${formatDate(new Date())}`)}
        <div class="doc">
          <div class="row2">
            <div>
              <b>Assets</b>
              <div class="tableWrap" style="margin-top:8px">
                <table style="min-width:520px">
                  <tbody>
                    ${assets.map(x=>rowKV(x[0], money(x[1]))).join('')}
                    ${rowKV('<b>Total Assets</b>', '<b>'+money(assetsTotal)+'</b>')}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <b>Liabilities & Equity</b>
              <div class="tableWrap" style="margin-top:8px">
                <table style="min-width:520px">
                  <tbody>
                    <tr><th colspan="2" style="text-align:left;background:#f3f4f6">Liabilities</th></tr>
                    ${liabilities.map(x=>rowKV(x[0], money(x[1]))).join('')}
                    ${rowKV('<b>Total Liabilities</b>', '<b>'+money(liabTotal)+'</b>')}
                    <tr><th colspan="2" style="text-align:left;background:#f3f4f6">Equity</th></tr>
                    ${equity.map(x=>rowKV(x[0], money(x[1]))).join('')}
                    ${rowKV('<b>Total Liabilities & Equity</b>', '<b>'+money(liabTotal+eqTotal)+'</b>')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="note" style="margin-top:10px">
            Note: Equity is computed as balancing figure to keep the statement balanced based on available data.
          </div>
        </div>
      `;
    }

    function rowKV(k,v){
      return `<tr><td>${k}</td><td style="text-align:right">${v}</td></tr>`;
    }

    // -----------------------------
    // Settings / Subscription / Backup
    // -----------------------------
    function loadSettingsForm(){
      $('sName').value = DB.settings.name||'';
      $('sPhone').value = DB.settings.phone||'';
      $('sEmail').value = DB.settings.email||'';
      $('sLoc').value = DB.settings.location||'';
      $('sAppFee').value = DB.settings.loanApplicationFee||20000;
      $('sProcRate').value = DB.settings.loanProcessingFeeRate||1;
      $('sCommissionRate').value = DB.settings.commissioningFeeRate||0.5;
      $('sDevFundRate').value = DB.settings.developmentFundRate||0.5;
      $('sVision').value = DB.settings.vision||'';
      $('sSharePrice').value = DB.settings.sharePrice || 10000;

      $('subEnd').value = DB.settings.subscriptionEndDate ? new Date(DB.settings.subscriptionEndDate).toISOString().split('T')[0] : '';

      $('logoPreview').innerHTML = DB.settings.logo ? `<img src="${DB.settings.logo}" style="max-width:100%;max-height:220px;border-radius:12px"/>` : 'No logo';
    }

    function saveSettings(e){
      e.preventDefault();
      DB.settings.name = $('sName').value.trim();
      DB.settings.phone = $('sPhone').value.trim();
      DB.settings.email = $('sEmail').value.trim();
      DB.settings.location = $('sLoc').value.trim();
      DB.settings.loanApplicationFee = safeParseNumber($('sAppFee').value||20000);
      DB.settings.loanProcessingFeeRate = safeParseNumber($('sProcRate').value||1);
      DB.settings.commissioningFeeRate = safeParseNumber($('sCommissionRate').value||0.5);
      DB.settings.developmentFundRate = safeParseNumber($('sDevFundRate').value||0.5);
      DB.settings.vision = $('sVision').value.trim();
      DB.settings.sharePrice = safeParseNumber($('sSharePrice').value || 10000);

      const file = $('sLogo').files[0];
      const done = (logoData)=>{
        if(logoData !== null) DB.settings.logo = logoData;
        saveDB();
        toast('Settings saved', 'success');
        updateLoginUI();
        renderShell();
        renderDashboard();
      };
      if(file){
        const r = new FileReader();
        r.onload = (ev)=>done(ev.target.result);
        r.readAsDataURL(file);
      }else done(null);
    }

    function changeAdminPassword(e){
      e.preventDefault();
      const cur = $('pCur').value;
      const n = $('pNew').value;
      const c = $('pCon').value;
      if(cur !== DB.settings.adminPassword){ toast('Current password is incorrect', 'error'); return; }
      if(n !== c){ toast('New passwords do not match', 'error'); return; }
      DB.settings.adminPassword = n;
      saveDB();
      toast('Admin password changed', 'success');
      e.target.reset();
    }

    function updateSubscription(e){
      e.preventDefault();
      if(currentUser.role!=='admin'){ toast('Admin only', 'error'); return; }
      
      // Verify developer code was validated
      if($('subDevCode').value !== 'PROFESSEURK.MBEBA1994/PAID' || $('subDays').disabled) {
        toast('You must verify the developer access code first', 'error');
        return;
      }
      
      const days = safeParseNumber($('subDays').value);
      if(days<=0){ toast('Enter valid days','error'); return; }
      
      // Calculate new end date based on current date plus days
      const end = new Date();
      end.setDate(end.getDate()+days);
      DB.settings.subscriptionEndDate = end.toISOString();
      saveDB();
      
      $('subEnd').value = end.toISOString().split('T')[0];
      toast('Subscription updated', 'success');
      
      // Reset form
      $('subDevCode').value = '';
      $('subDays').value = '';
      $('subDays').disabled = true;
      $('verifyDevBtn').disabled = false;
      $('updateSubBtn').disabled = true;
    }

    function exportBackup(){
      const data = clone(DB);
      data.meta = data.meta || {};
      data.meta.version = BACKUP_VERSION;
      data.meta.exportedAt = new Date().toISOString();

      const blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SGMS_Backup_${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Backup exported', 'success');
    }

    function importBackup(evt){
      const file = evt.target.files && evt.target.files[0];
      if(!file) return;
      const r = new FileReader();
      r.onload = (e)=>{
        try{
          const data = JSON.parse(e.target.result);
          if(!data.settings || !Array.isArray(data.members)){ throw new Error('Invalid backup format'); }
          
          // Preserve current subscription end date if importing on a different device
          const currentSubEndDate = DB.settings.subscriptionEndDate;
          
          // Import all data
          DB = data;
          
          // Ensure backwards compatibility with earlier versions
          DB.meta = DB.meta || { version: BACKUP_VERSION, createdAt: new Date().toISOString() };
          DB.shareDividendDistributions = DB.shareDividendDistributions || [];
          DB.googleDriveData = DB.googleDriveData || { connected: false, lastSync: null, fileId: null };
          DB.loanPayments = DB.loanPayments || [];
          
          // Default for loan payment installments
          for(const loan of DB.loans) {
            if(loan.installments === undefined && loan.status === 'Approved') {
              loan.installments = { enabled: false };
            }
          }
          
          // Default commissioning fee rate and development fund rate
          DB.settings.commissioningFeeRate = DB.settings.commissioningFeeRate || 0.5;
          DB.settings.developmentFundRate = DB.settings.developmentFundRate || 0.5;
          
          // Keep subscription end date from current device
          if (currentSubEndDate) {
            DB.settings.subscriptionEndDate = currentSubEndDate;
          }
          
          saveDB();
          toast('Backup imported successfully', 'success');
          // reload UI safely
          if(currentUser) renderShell();
          updateLoginUI();
          navigate('dashboard');
        }catch(err){
          console.error("Import error:", err);
          toast('Import failed: invalid backup file', 'error');
        }
      };
      r.readAsText(file);
      evt.target.value='';
    }
    
    // -----------------------------
    // Google Drive Integration
    // -----------------------------
    let syncScheduled = false;
    
    function updateDriveConnectionUI() {
      const connected = DB.googleDriveData?.connected || false;
      $('connectDrive').style.display = connected ? 'none' : 'inline-block';
      $('disconnectDrive').style.display = connected ? 'inline-block' : 'none';
      $('syncDrive').style.display = connected ? 'inline-block' : 'none';
      
      const lastSync = DB.googleDriveData?.lastSync;
      $('driveStatus').textContent = connected ? 'Connected to Google Drive' : 'Not connected';
      $('driveLastSync').textContent = lastSync ? `Last sync: ${formatDate(lastSync)}` : '';
    }
    
    function connectGoogleDrive() {
      // In real implementation, this would use the Google Drive API
      // For this offline version, we simulate the connection
      DB.googleDriveData.connected = true;
      DB.googleDriveData.lastSync = new Date().toISOString();
      DB.googleDriveData.fileId = "mock-file-id-" + id();
      saveDB();
      updateDriveConnectionUI();
      toast('Connected to Google Drive (Simulated)', 'success');
    }
    
    function disconnectGoogleDrive() {
      if(!confirm('Disconnect from Google Drive? Your data will remain saved in the cloud until you reconnect.')) return;
      
      DB.googleDriveData.connected = false;
      saveDB();
      updateDriveConnectionUI();
      toast('Disconnected from Google Drive', 'warning');
    }
    
    function syncWithGoogleDrive() {
      // Simulate syncing with Drive
      toast('Syncing with Google Drive...', 'info');
      
      setTimeout(() => {
        DB.googleDriveData.lastSync = new Date().toISOString();
        saveDB();
        updateDriveConnectionUI();
        toast('Data synced with Google Drive', 'success');
      }, 1000);
    }
    
    function scheduleDriveSync() {
      if(syncScheduled || !DB.googleDriveData.connected) return;
      
      syncScheduled = true;
      setTimeout(() => {
        if(DB.googleDriveData.connected) {
          syncWithGoogleDrive();
        }
        syncScheduled = false;
      }, 5000); // Sync after 5 seconds of inactivity
    }

    // -----------------------------
    // Manual Forms in Settings
    // -----------------------------
    function openManualForm(type){
      if(type==='membership'){
        openDocModal('Manual Membership Registration Form', `
          ${docHeaderHTML('MEMBERSHIP REGISTRATION FORM')}
          <div class="doc">
            <div class="note">Fill in by handwriting or type after exporting to Word.</div>
            <div style="height:10px"></div>

            <b>Personal Details</b>
            ${lineField('First Name')}
            ${lineField('Last Name')}
            ${lineField('Date of Birth')}
            ${lineField('Gender')}
            ${lineField('NIN Number')}
            ${lineField('Nationality')}
            ${lineField('Phone Number')}
            ${lineField('Email Address')}
            ${lineField('District')}
            ${lineField('Village/Town')}
            ${lineField('Occupation')}
            ${lineField('Account Type')}
            ${lineField('Account Number')}
            ${lineField('Member Photo (Attach)')}

            <div style="height:16px"></div>
            <div class="docGrid">
              <div>
                <div style="margin-top:24px">
                  <span style="border-top:1px solid #111827; padding-top:6px; display:inline-block; min-width:260px">Applicant Signature</span>
                </div>
              </div>
              <div>
                <div style="margin-top:24px">
                  <span style="border-top:1px solid #111827; padding-top:6px; display:inline-block; min-width:260px">Authorized Signature / Stamp</span>
                </div>
              </div>
            </div>
          </div>
        `);
      }else{
        openDocModal('Manual Loan Application Form', `
          ${docHeaderHTML('LOAN APPLICATION FORM')}
          <div class="doc">
            <div class="note">Fill in by handwriting or type after exporting to Word.</div>
            <div style="height:10px"></div>

            <b>Applicant Details</b>
            ${lineField('Applicant Full Name')}
            ${lineField('Account Number')}
            ${lineField('Phone Number')}
            ${lineField('Total Savings (at application)')}

            <div style="height:10px"></div>
            <b>Loan Details</b>
            ${lineField('Loan Category')}
            ${lineField('Loan Amount (UGX)')}
            ${lineField('Duration (Days/Weeks/Months/Years)')}
            ${lineField('Interest Rate (%)')}
            ${lineField('Purpose of the Loan')}

            <div style="height:10px"></div>
            <b>Guarantor 1</b>
            ${lineField('Name')}
            ${lineField('Account Number')}
            ${lineField('Phone')}
            ${lineField('Savings Available')}

            <div style="height:10px"></div>
            <b>Guarantor 2</b>
            ${lineField('Name')}
            ${lineField('Account Number')}
            ${lineField('Phone')}
            ${lineField('Savings Available')}

            <div style="height:16px"></div>
            <div class="docGrid">
              <div>
                <div style="margin-top:24px">
                  <span style="border-top:1px solid #111827; padding-top:6px; display:inline-block; min-width:260px">Applicant Signature</span>
                </div>
              </div>
              <div>
                <div style="margin-top:24px">
                  <span style="border-top:1px solid #111827; padding-top:6px; display:inline-block; min-width:260px">Authorized Signature / Stamp</span>
                </div>
              </div>
            </div>
          </div>
        `);
      }
    }

    function lineField(label){
      return `<div class="kv"><b>${label}</b><span style="flex:1; border-bottom:1px solid #111827; margin-left:12px">&nbsp;</span></div>`;
    }

    // -----------------------------
    // Document copy to Word (preserve look)
    // -----------------------------
    function copyDocFromElement(elementId, title){
      const el = $(elementId);
      if(!el){ toast('Nothing to copy', 'error'); return; }
      const html = el.innerHTML;

      // Create a Word-compatible HTML document
      const doc =
`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHTML(title||'Document')}</title>
<style>
  body{font-family:Segoe UI, Arial, sans-serif; color:#111827;}
  table{border-collapse:collapse; width:100%}
  th,td{border:1px solid #e5e7eb; padding:8px; text-align:left; vertical-align:top}
  thead th{background:#1e3c72; color:#fff}
  .doc{border:1px solid #c7d2fe; border-radius:12px; padding:16px}
  .docHeader{display:flex; gap:14px; align-items:center; padding-bottom:12px; border-bottom:2px solid #1e3c72; margin-bottom:12px; justify-content:center}
  .dLogo{width:70px;height:70px;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#f3f4f6}
  .dLogo img{width:100%;height:100%;object-fit:cover}
  .dTitle{font-weight:900;font-size:18px;color:#1e3c72}
  .dSub{color:#374151;font-size:13px;line-height:1.35}
  .kv{display:flex; gap:10px; justify-content:space-between; border-bottom:1px dotted #d1d5db; padding:6px 0}
</style>
</head>
<body>${html}</body></html>`;

      const blob = new Blob([doc], {type:'application/msword'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (title||'Document').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'_') + '.doc';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Word document exported (.doc)', 'success');
    }

    function printElement(elementId){
      // Put element content into docModalContent for printing without showing UI clutter
      const el = $(elementId);
      if(!el) return;
      $('docModalTitle').textContent = 'Print';
      $('docModalContent').innerHTML = el.innerHTML;
      $('docModal').style.display='block';
      setTimeout(()=>window.print(), 80);
    }

    // -----------------------------
    // Modal helpers
    // -----------------------------
    function closeModal(id){ $(id).style.display='none'; }
    function openDocModal(title, html){
      $('docModalTitle').textContent = title;
      $('docModalContent').innerHTML = html;
      $('docModal').style.display='block';
    }

    function docHeaderHTML(docTitle, subtitle=''){
      const logo = DB.settings.logo || '';
      const line2 = `${escapeHTML(DB.settings.location||'')} ${DB.settings.phone? ' | '+escapeHTML(DB.settings.phone):''} ${DB.settings.email? ' | '+escapeHTML(DB.settings.email):''}`;
      return `
        <div class="doc">
          <div class="docHeader">
            <div class="dLogo">${logo?`<img src="${logo}" alt="Logo"/>`:'<b>LOGO</b>'}</div>
            <div>
              <div class="dTitle">${escapeHTML(DB.settings.name||'Sacco Group')}</div>
              <div class="dSub">${line2}<br><b>${escapeHTML(docTitle||'DOCUMENT')}</b>${subtitle?`<br>${escapeHTML(subtitle)}`:''}</div>
            </div>
          </div>
        </div>
      `;
    }

    function escapeHTML(s){
      return String(s||'').replace(/[&<>"']/g, (m)=>({
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
      }[m]));
    }

    // -----------------------------
    // Init
    // -----------------------------
    function init(){
      try {
        loadDB();
        
        // Check if developer was already verified in this browser
        const devVerified = localStorage.getItem('developerVerified') === 'true';
        if(devVerified) {
          $('developerAccessOverlay').style.display = 'none';
          if(checkSubscription()) {
            $('loginScreen').style.display = 'flex';
          }
        }
        
        updateLoginUI();

        // defaults
        $('tDate').value = todayISO();
        $('eDate').value = todayISO();
        $('distDate').value = todayISO();
        $('dividendDate').value = todayISO();
        $('paymentDate').value = todayISO();

        // preload history section
        renderDistributionHistory();

        // improve speed on mobile by closing sidebar on outside click
        document.addEventListener('click', (e)=>{
          if(window.innerWidth>=992) return;
          const sb = $('sidebar');
          if(!sb.classList.contains('open')) return;
          const clickInside = sb.contains(e.target) || (e.target.closest && e.target.closest('.hamburger'));
          if(!clickInside) sb.classList.remove('open');
        });
      } catch(e) {
        console.error("Initialization error:", e);
        // Attempt recovery
        DB = defaultData();
        const end = new Date();
        end.setDate(end.getDate() + DB.settings.subscriptionDays);
        DB.settings.subscriptionEndDate = end.toISOString();
        saveDB();
        updateLoginUI();
      }
    }

    window.onload = init;
  </script>