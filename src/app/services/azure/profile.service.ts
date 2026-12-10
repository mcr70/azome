import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface UserProfile {
  displayName: string;
  mail: string;
  userPrincipalName: string;
  id: string;
}

@Injectable({
  providedIn: 'root'
})
export class ProfileService {
  private graphEndpoint = 'https://graph.microsoft.com/v1.0/me';

  constructor(private http: HttpClient) {}

  // AuthInterceptor or the local proxy provides the token for this request.
  public getMyProfile(): Observable<UserProfile> {
    return this.http.get<UserProfile>(this.graphEndpoint);
  }
}