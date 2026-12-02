import sys
import os
sys.path.insert(0, os.path.abspath("backend"))

from app.seed import seed_database
seed_database()

from app.database import SessionLocal
from app.models import (
    User, BusinessParty, PartCatalog, PartUnit, Location,
    InwardDC, InwardDCItem, InwardUnitReceipt, OutwardDC, OutwardDCItem,
    OutwardUnitAllocation, Attachment, StockMovement
)

db = SessionLocal()
print("--- 13 AUTHORITATIVE TABLES ROW COUNTS ---")
print("1. Users:", db.query(User).count())
print("2. BusinessParties:", db.query(BusinessParty).count())
print("3. PartCatalog:", db.query(PartCatalog).count())
print("4. PartUnits (Permanent UIDs):", db.query(PartUnit).count())
print("5. Locations:", db.query(Location).count())
print("6. InwardDCs:", db.query(InwardDC).count())
print("7. InwardDCItems:", db.query(InwardDCItem).count())
print("8. InwardUnitReceipts:", db.query(InwardUnitReceipt).count())
print("9. OutwardDCs:", db.query(OutwardDC).count())
print("10. OutwardDCItems:", db.query(OutwardDCItem).count())
print("11. OutwardUnitAllocations:", db.query(OutwardUnitAllocation).count())
print("12. Attachments:", db.query(Attachment).count())
print("13. StockMovements:", db.query(StockMovement).count())
db.close()
