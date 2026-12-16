import { expect, it } from "vitest";
import { planningSummary } from "./planningAnalytics";

it("counts simultaneous meeting conflicts once per faculty member",()=>{
  const faculty={Date:"2026-12-17","Employee ID":"a","Meeting ID":"m","Overlap start":"10:30:00","Overlap end":"11:00:00"};
  const result=planningSummary("meeting-conflicts",[faculty,{...faculty,"Overlap start":"10:45:00","Overlap end":"11:15:00"},{...faculty,"Employee ID":"b"}]);
  expect(result.points).toEqual([{label:"2026-12-17",value:75}]);
});
it("weights weekly absence rates by confirmed scheduled duty hours",()=>{
  const result=planningSummary("absence-coverage",[{Date:"2026-12-17","Scheduled hours":8,"Absent hours":1},{Date:"2026-12-18","Scheduled hours":2,"Absent hours":1}]);
  expect(result.points).toEqual([{label:"2026-12-14",value:20}]);
});
it("weights section fill by seats and retains sections without snapshots",()=>{
  const result=planningSummary("section-demand",[{Course:"A",Enrollment:40,Seats:40,Waitlist:8},{Course:"A",Enrollment:20,Seats:60,Waitlist:0},{Course:"B",Seats:null}]);
  expect(result.points).toEqual([{label:"A",value:60}]);
  expect(result.metrics.map(m=>m[1])).toEqual(["60%",8,40,"2 / 3"]);
});
it("shows the closing balance for the last week rather than summing week-end balances",()=>{
  const data=planningSummary("weekly-throughput",[{"Week starting":"2026-12-14",Entered:4,Exited:3,"Closing backlog":3},{"Week starting":"2026-12-07",Entered:2,Exited:1,"Closing backlog":2}]);
  expect(data.metrics.map(m=>m[1])).toEqual([6,4,3]);
});
