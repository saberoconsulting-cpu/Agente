/// <reference types="jest" />
import {ExecutionContext, ForbiddenException} from '@nestjs/common';
import {ApiKeyGuard} from './api-key.guard';

describe('expired trial dashboard access',()=>{
  const payload={company_id:'trial-company',role:'owner'};

  function setup(method:string,path:string) {
    const context={
      getHandler:()=>null,
      getClass:()=>null,
      switchToHttp:()=>({getRequest:()=>({method,path,headers:{},header:()=> 'Bearer signed-token'})}),
    } as unknown as ExecutionContext;
    const company=jest.fn();
    const guard=new ApiKeyGuard(
      {getAllAndOverride:()=>undefined} as any,
      {verifyAccessToken:()=>payload,meForPayload:async()=>payload} as any,
      {managed:true,assertCompany:jest.fn(),company} as any,
      {trialExpired:()=>true} as any,
    );
    return {guard,context,company};
  }

  it.each([
    ['GET','/api/v1/auth/me'],
    ['GET','/api/v1/dashboard/summary'],
    ['POST','/api/v1/platform/trial/checkout'],
    ['POST','/api/v1/auth/logout'],
  ])('allows %s %s without resuming the agent',async(method,path)=>{
    const {guard,context,company}=setup(method,path);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(company).not.toHaveBeenCalled();
  });

  it.each([
    ['GET','/api/v1/opportunities'],
    ['POST','/api/v1/dashboard/summary'],
    ['POST','/api/v1/agent-settings'],
  ])('blocks %s %s',async(method,path)=>{
    const {guard,context}=setup(method,path);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
