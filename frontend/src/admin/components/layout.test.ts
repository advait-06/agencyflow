import {expect,it} from "vitest"
import {infer,required} from "./layout"
it("maps text headers in sample order without copying private values",()=>{
 const {layout}=infer("Example Retail Invoice\nSecret customer address\nHSN Particulars Qty Rate GST Amount\nItem name 4 6 24",.707)
 expect(layout.order).toEqual(["hsn","label","qty","rate","gst","total"])
 expect(layout.title).toBe("RETAIL INVOICE")
 expect(JSON.stringify(layout)).not.toContain("Secret")
})
it("keeps required fields on incomplete samples",()=>{
 const {layout}=infer("Qty HSN Free",.77)
 expect(layout.order).toEqual(expect.arrayContaining(required))
 expect(layout.paper).toBe("letter")
})
