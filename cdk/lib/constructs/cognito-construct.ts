// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import * as cdk from 'aws-cdk-lib';
import { RemovalPolicy } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { NagSuppressions } from 'cdk-nag';
import { Construct } from 'constructs';

interface CognitoConstructProps {
  appName: string;
  environment: string;
}

export class CognitoConstruct extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: CognitoConstructProps) {
    super(scope, id);

    // Create User Pool
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `${props.appName}-${props.environment}-user-pool`,
      selfSignUpEnabled: true,
      signInAliases: {
        username: true,
      },
      accountRecovery: cognito.AccountRecovery.NONE,
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
      },
      removalPolicy: RemovalPolicy.DESTROY,
      deletionProtection: false,
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: {
        sms: true,
        otp: true,
      },
    });

    // Create default users and groups
    const userGroups = [
      { group: 'admin', users: ['admin-user'] },
      { group: 'researcher', users: ['researcher-user'] },
    ];

    userGroups.forEach((element) => {
      const userPoolGroup = new cognito.CfnUserPoolGroup(
        this,
        `UserGroup${element.group}`,
        {
          groupName: element.group,
          userPoolId: this.userPool.userPoolId,
        }
      );

      element.users.forEach((username) => {
        const user = new cognito.CfnUserPoolUser(this, `${username}`, {
          userPoolId: this.userPool.userPoolId,
          username: username,
          messageAction: 'SUPPRESS',
          userAttributes: [],
        });

        const userGroupAttachment = new cognito.CfnUserPoolUserToGroupAttachment(
          this,
          `${username}ToGroupAttachment`,
          {
            groupName: element.group,
            username: username,
            userPoolId: this.userPool.userPoolId,
          }
        );

        userGroupAttachment.node.addDependency(userPoolGroup);
        userGroupAttachment.node.addDependency(user);
      });
    });

    // Create User Pool Client
    this.userPoolClient = new cognito.UserPoolClient(
      this,
      'UserPoolClient',
      {
        userPool: this.userPool,
        userPoolClientName: `${props.appName}-${props.environment}-user-pool-client`,
        generateSecret: false,
        authFlows: {
          adminUserPassword: true,
          userPassword: true,
          userSrp: true,
          custom: true,
        },
        refreshTokenValidity: cdk.Duration.days(30),
        accessTokenValidity: cdk.Duration.hours(1),
        idTokenValidity: cdk.Duration.hours(1),
        preventUserExistenceErrors: true,
      }
    );

    // No Cognito Identity Pool is created. The frontend authenticates with the
    // User Pool only, and all S3 access goes through API Gateway Lambdas that
    // enforce per-user ownership (presigned upload URLs, owner-checked reads).
    // An identity pool role with bucket-wide S3 access would let any signed-in
    // user bypass those checks and read, overwrite or delete other users' data.
    // If direct browser S3 access is ever needed, scope it to the
    // ${cognito-identity.amazonaws.com:sub}/ prefix and namespace keys to match.

    // Add NAG suppressions
    NagSuppressions.addResourceSuppressions(this.userPool, [
      {
        id: 'AwsSolutions-COG3',
        reason: 'Advanced security features not required for this prototype environment',
      },
    ]);

    NagSuppressions.addResourceSuppressions(
      this.userPool,
      [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'SMS role automatically created by Cognito for MFA',
          appliesTo: ['Resource::*'],
        },
      ],
      true
    );
  }
}