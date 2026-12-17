use soroban_sdk::{contractevent, Address, String};

#[contractevent(topics = ["otorga", "submitted"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Submitted {
    #[topic]
    pub i: u32,
    pub at: u64,
    pub evidence: String,
}

#[contractevent(topics = ["otorga", "approved"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Approved {
    #[topic]
    pub i: u32,
}

#[contractevent(topics = ["otorga", "disputed"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Disputed {
    #[topic]
    pub i: u32,
    pub by: Address,
    pub reason: String,
}

#[contractevent(topics = ["otorga", "released"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Released {
    #[topic]
    pub i: u32,
    pub to_provider: i128,
    pub to_client: i128,
}

#[contractevent(topics = ["otorga", "expired"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Expired {
    #[topic]
    pub i: u32,
    pub amount: i128,
}
